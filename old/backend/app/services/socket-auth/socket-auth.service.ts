import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import { JWT_TYPE, SESSION_SCOPE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Namespace, Socket } from 'socket.io'

import type { Locale, MessageKey } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'
import { ACCESS_TOKEN_COOKIE } from '#services/session/session.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

import type { JwtDecoder, SocketAuthOptions } from './socket-auth.contract'
import { SocketAuthContract } from './socket-auth.contract'

/**
 * An expected handshake refusal: the message and the `code` go to the client. The
 * `code` travels in `err.data` (https://socket.io/docs/v4/middlewares/, "Handling
 * middleware error"), and it is by it that the frontend decides to renew the session; the
 * message stays the same for the old client that still compares it.
 */
class SocketAuthError extends Error {
  constructor(
    readonly key: MessageKey,
    readonly code: string,
    /** The account language, when the token was already read (`i18n.md` §3). */
    readonly locale?: Locale,
  ) {
    super(key)
  }
}

/** The error `next` delivers to the client: message and `data.code`. */
class SocketHandshakeRefusal extends Error {
  readonly data: { readonly code: string }

  constructor(message: string, code: string) {
    super(message)
    this.data = { code }
  }
}

@Service()
export default class SocketAuthService implements SocketAuthContract {
  /** The namespaces whose sockets `disconnectUser` reaches. */
  private readonly namespaces = new Set<Namespace>()

  constructor(
    private readonly session: SessionService,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
    private readonly workspaceLookup: WorkspaceLookupService,
    private readonly i18n: I18nService,
  ) {}

  protect(
    namespace: Namespace,
    decode: JwtDecoder,
    options: SocketAuthOptions = {},
  ): void {
    this.track(namespace)
    // The Socket.IO middleware expects a synchronous function: the async part goes to its own
    // method, called with `void`, with the `try` that answers `next`.
    namespace.use((socket, next) => {
      void this.authorize(socket, next, decode, options)
    })
  }

  track(namespace: Namespace): void {
    this.namespaces.add(namespace)
  }

  disconnectUser(userId: string): void {
    if (!userId) return

    for (const namespace of this.namespaces) {
      namespace.in(TenantScope.userRoom(userId)).disconnectSockets(true)
    }
  }

  private async authorize(
    socket: Socket,
    next: (error?: Error) => void,
    decode: JwtDecoder,
    options: SocketAuthOptions,
  ): Promise<void> {
    // Without the `try`, a database failure on the lookup let the promise reject
    // without calling `next`: the handshake stayed hanging until the
    // client timeout. Failing here is refusing the connection.
    try {
      await this.authenticate(socket, decode, options)
      // The room `disconnectUser` targets, whatever the plane the socket enters.
      void socket.join(TenantScope.userRoom(this.userIdOf(socket)))
      next()
    } catch (error) {
      // Without an account read, the language is that of the browser that opened the socket.
      const requested = this.i18n.resolve(
        socket.handshake.headers['accept-language'],
      )
      let refusal = new SocketHandshakeRefusal(
        this.i18n.translator(requested)('common.socket_auth_failed'),
        'SERVER_ERROR',
      )
      if (error instanceof SocketAuthError) {
        const t = this.i18n.translator(error.locale ?? requested)
        refusal = new SocketHandshakeRefusal(t(error.key), error.code)
      } else logger.error({ err: error }, '[socket-auth > protect][error]:')
      next(refusal)
    }
  }

  private async authenticate(
    socket: {
      handshake: { headers: { cookie?: string } }
      data: { user?: unknown }
    },
    decode: JwtDecoder,
    options: SocketAuthOptions,
  ): Promise<void> {
    const accessToken = this.session.extractLastCookieValue(
      socket.handshake.headers.cookie,
      ACCESS_TOKEN_COOKIE,
    )

    if (!accessToken) {
      throw new SocketAuthError(
        'common.authentication_required',
        'AUTHENTICATION_REQUIRED',
      )
    }

    const decoded = decode(accessToken)
    if (!decoded || decoded.type !== JWT_TYPE.ACCESS) {
      // Expired falls here: the same `AUTHENTICATION_REQUIRED` as HTTP, which renews.
      throw new SocketAuthError(
        'common.invalid_token',
        'AUTHENTICATION_REQUIRED',
      )
    }
    // The password recovery session only changes the password, as the HTTP middleware
    // refuses (SESSION_SCOPE_FORBIDDEN): on the socket it opened notifications
    // and jobs of the account without changing any password.
    if ((decoded.scope ?? SESSION_SCOPE.FULL) !== SESSION_SCOPE.FULL) {
      throw new SocketAuthError(
        'http.access_denied',
        'FORBIDDEN',
        decoded.locale,
      )
    }

    // The lookup runs **always**, not only when there is a privilege requirement: the
    // token signature stays valid until it expires after the account goes to the
    // trash, is deactivated or changes password. While this was conditional
    // on `requireMaster`/`requirePrivileged`, the notification and
    // table import namespaces accepted the connection of an already discarded account. The
    // check is the same as the HTTP middleware because it is now the same line.
    const user = await this.session.currentSessionUser(decoded)

    if (!user) {
      throw new SocketAuthError(
        'user.session_expired',
        'SESSION_REVOKED',
        decoded.locale,
      )
    }

    if (options.requireMaster && !(await this.userGroup.isMaster(user))) {
      throw new SocketAuthError(
        'http.access_denied',
        'FORBIDDEN',
        decoded.locale,
      )
    }
    if (
      !options.requireMaster &&
      options.requirePrivileged &&
      !(await this.userGroup.isPrivileged(user))
    ) {
      throw new SocketAuthError(
        'http.access_denied',
        'FORBIDDEN',
        decoded.locale,
      )
    }

    socket.data.user = decoded
  }

  /**
   * The plan requested in the handshake, if the user is a member of it.
   *
   * This is the **only** plan entry that does not go through `workspace-hook` +
   * `authentication-middleware`, which do exactly this lookup and return
   * 403 `NOT_A_WORKSPACE_MEMBER`. Without the check, the client chose the room
   * by sending an id in `auth`; the `userId` comes from the JWT, so the damage was contained,
   * but `csv-import-socket` compares the job plan against this same value.
   *
   * A failure becomes the installation, not a disconnection: it is the default plan of any
   * request and delivers nothing of any environment.
   */
  async resolvePlane(userId: string, requested: unknown): Promise<string> {
    const workspaceId = this.workspaceIdFrom(requested)

    if (!workspaceId) return ''

    const member = await this.workspaceLookup.findMembership(
      workspaceId,
      userId,
    )

    if (member) return workspaceId

    const user = await this.users.findActiveView(userId)
    const isMaster = await this.userGroup.isMaster(user)

    // Same rule as `attachWorkspace`: MASTER is the installation super admin and
    // enters any environment without membership.
    if (isMaster) return workspaceId

    return ''
  }

  /**
   * The environment id requested in the handshake, or `null` if what came cannot be
   * an id.
   *
   * The handshake `auth` is **arbitrary JSON**: the client chooses the type, not
   * only the value. The parameter was annotated `string` and went straight to
   * `findMembership`, which builds `findOne({ workspace: <valor> })` — sending
   * `{"$ne": null}` matched the first membership of the account and the request was
   * approved, with the operator travelling into the authorization decision.
   *
   * That is why the parameter is `unknown`: the annotation lied, and an annotation does not
   * check anything at runtime. The six frontend hooks always send the `_id` as a
   * string, so requiring the ObjectId shape does not refuse a legitimate client.
   */
  private workspaceIdFrom(requested: unknown): string | null {
    if (typeof requested !== 'string') return null

    const trimmed = requested.trim()

    if (!OBJECT_ID_REGEX.test(trimmed)) return null

    return trimmed
  }

  userIdOf(socket: Socket): string {
    const data: unknown = socket.data
    if (typeof data !== 'object' || data === null) return ''
    if (!('user' in data)) return ''
    const user = data.user
    if (typeof user !== 'object' || user === null) return ''
    if (!('sub' in user) || typeof user.sub !== 'string') return ''
    return user.sub
  }

  joinUserRoom(namespace: Namespace): void {
    namespace.on('connection', (socket) => {
      const userId = this.userIdOf(socket)
      if (!userId) return

      // The room carries the plan because the same account may be connected in two
      // environments at the same time (two tabs). Without it one customer's
      // notification would show up in the other's tab.
      //
      // Absence of `workspace` in the handshake means **installation**, not
      // "does not join": before there was an early return here, and since the client never
      // sent that field, nobody joined any room; nothing was delivered.
      // No type annotation on purpose: the handshake `auth` is arbitrary
      // JSON, and what checks the shape is `workspaceIdFrom`.
      const requested: unknown = socket.handshake.auth?.workspace

      void this.joinResolvedPlane(socket, userId, requested)
    })
  }

  /**
   * Fire-and-forget of `connection`, which is synchronous. Extracted so the `void`
   * has an `async` method with its own `try/catch`, as rule 7 requires.
   */
  private async joinResolvedPlane(
    socket: { join: (room: string) => void },
    userId: string,
    requested: unknown,
  ): Promise<void> {
    try {
      const workspace = await this.resolvePlane(userId, requested)
      socket.join(TenantScope.userPlaneRoom(userId, workspace))
    } catch (error) {
      // Without a resolved plan, no room: joining the installation one was
      // failing open by default.
      logger.error({ err: error }, '[socket-auth > joinUserRoom][error]:')
    }
  }
}
