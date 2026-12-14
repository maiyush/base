import {
  ActorValidator,
  type Actor,
  JWT_TYPE,
  SESSION_SCOPE,
} from '@lowcodejs/shared'
import type { JWTPayload, ValueOf, User } from '@lowcodejs/shared'
import type { FastifyRequest } from 'fastify'
import { getInstanceByToken, Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'
import { ACCESS_TOKEN_COOKIE } from '#services/session/session.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

export type AuthOptions = {
  /** A public route: without a token it goes on, with a token it populates `request.actor`. */
  readonly optional?: boolean
  /**
   * The session scope the route accepts. Omitted, it is `FULL`: the route only opens to
   * the application use session.
   *
   * The only route with another value is the one that finishes the password change, which is the
   * only right the recovery session buys. See `SESSION_SCOPE`.
   */
  readonly scope?: ValueOf<typeof SESSION_SCOPE>
}

export type RequestHook = (request: FastifyRequest) => Promise<void>

@Service()
/**
 * Reads the access token from the cookie, verifies it, validates the claims against
 * the `ActorSchema` of `@lowcodejs/shared` and leaves the `actor` on the request
 * (`backend.md` §4.3, `backend-fastify.md` §3).
 */
export class AuthenticationMiddleware {
  constructor(
    private readonly session: SessionService,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The session `sub`, or the 401 `AUTHENTICATION_REQUIRED`. The guard
   * middlewares (`permission`, `role`, `workspace-target`) run after this one and
   * make the same session requirement through here.
   */
  requireUserId(request: FastifyRequest): string {
    return AuthenticationMiddleware.actor(request).id
  }

  /**
   * The `actor` of an authenticated route, for the controller to pass on in the payload.
   * The hook already refused the request without a session; the 401 here only narrows the type
   * (`actor` is `null` until the hook runs, `_types/fastify.d.ts`).
   */
  static actor(request: FastifyRequest): Actor {
    if (!request.actor) {
      const t = getInstanceByToken(I18nService).translator(request.locale)
      throw AuthenticationMiddleware.unauthorized(t)
    }
    return request.actor
  }

  // A literal here: the OpenAPI generator reads the route 401 from this file.
  private static unauthorized(t: Translate): HTTPException {
    return HTTPException.Unauthorized(
      t('common.authentication_required'),
      'AUTHENTICATION_REQUIRED',
    )
  }

  /**
   * An authenticated session, but issued for something else. It is 403 and not 401 on
   * purpose: the credential is valid, what is missing is the right — and a 401 would make
   * the client try to renew, which changes the scope of nothing.
   */
  private forbiddenScope(t: Translate): HTTPException {
    return HTTPException.Forbidden(
      t('http.session_scope_forbidden'),
      'SESSION_SCOPE_FORBIDDEN',
    )
  }

  /**
   * Membership: being in the workspace is what gives access to it. The authority
   * *inside* it keeps coming from the groups' capabilities; that is why here only
   * "gets in or does not" is decided.
   *
   * MASTER is the installation super admin and enters any workspace without
   * membership; in that case `request.membership` stays empty on purpose, so as
   * not to invent a link that does not exist.
   *
   * **The environment comes from the header, and only from it.** There was a fallback through the last
   * used environment (stored on the account), and it hijacked the plane: without the header,
   * "I want the instance" and "guess for me" arrived as the same signal, and a
   * client that omitted the header never again saw the instance plane. The
   * field left the account along with the fallback. A missing header means the
   * instance, period; whoever wants an environment asks for it.
   */
  private async attachWorkspace(
    request: FastifyRequest,
    user: User,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    if (!request.workspace) return

    const entry = await this.userGroup.enterWorkspace(
      request.workspace._id,
      user,
    )

    if (entry.admitted) {
      request.membership = entry.membership
      return
    }

    throw HTTPException.Forbidden(
      t('http.not_a_workspace_member'),
      'NOT_A_WORKSPACE_MEMBER',
    )
  }

  handle(options: AuthOptions = { optional: false }): RequestHook {
    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      const accessToken = this.session.getRequestCookie(
        request,
        ACCESS_TOKEN_COOKIE,
      )

      if (!accessToken) {
        if (options.optional) return
        throw AuthenticationMiddleware.unauthorized(t)
      }

      // `verifyToken` checks the RS256 signature and the expiration; `decode` only
      // deserializes and would accept a forged token.
      const decoded: JWTPayload | null = await this.session.verifyToken(
        request,
        accessToken,
      )

      if (!decoded || decoded.type !== JWT_TYPE.ACCESS) {
        if (options.optional) return
        throw AuthenticationMiddleware.unauthorized(t)
      }

      // A token prior to the field was born on an installation where every session was
      // full; refusing it would bring down whoever was logged in at the deploy.
      const scope = decoded.scope ?? SESSION_SCOPE.FULL
      const required = options.scope ?? SESSION_SCOPE.FULL

      if (scope !== required) {
        // On a public route a session of a foreign scope simply does not count:
        // it goes on as a visitor, instead of answering an error where the absence of a
        // token would pass.
        if (options.optional) return
        throw this.forbiddenScope(t)
      }

      const user = await this.session.currentSessionUser(decoded)

      if (!user) {
        if (options.optional) return
        throw AuthenticationMiddleware.unauthorized(t)
      }

      // The claims go through the schema: a token of another version, or with a role or
      // language outside the list, does not become an `actor`. The account language comes in the claim;
      // the access issued before it (it lives 15 min) stays on `Accept-Language`.
      const parsed = ActorValidator.safeParse({
        id: decoded.sub,
        email: decoded.email,
        roles: [decoded.role],
        locale: decoded.locale ?? request.locale,
      })

      if (!parsed.success) {
        if (options.optional) return
        throw AuthenticationMiddleware.unauthorized(t)
      }

      const actor = parsed.data

      request.actor = actor
      // With a session, the account language prevails over `Accept-Language`
      // (`backend-fastify.md` §12): validation and the edge speak the same.
      request.locale = actor.locale

      await this.attachWorkspace(request, user)
    }
  }

  /**
   * Adapter for the route decorator: `onRequest: [...]` is evaluated when the
   * class is decorated, before any instance exists to inject into, so the
   * instance is resolved here, on the call (`backend-fastify.md` §1).
   */
  static hook(options?: AuthOptions): RequestHook {
    return getInstanceByToken(AuthenticationMiddleware).handle(options)
  }
}
