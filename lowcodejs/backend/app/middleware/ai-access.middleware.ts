import { ActorValidator, UserRoles } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'
import type { FastifyRequest } from 'fastify'
import { getInstanceByToken, Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import AiAccessService from '#services/ai-access/ai-access.service'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

import type { RequestHook } from './authentication.middleware'

/** The header the secret travels in. Never in the URL — see the class below. */
export const AI_ACCESS_HEADER = 'authorization'
export const AI_ACCESS_SCHEME = 'Bearer '

/**
 * Authenticates an agent request through the credential secret and populates
 * `request.actor` with its **owner**.
 *
 * This is an **additional** path: the cookie `AuthenticationMiddleware` is not
 * touched. A route that uses this one does not accept a cookie, and a route that uses that one does not
 * accept a secret — neither of them gained a second way in.
 *
 * **Why the secret comes in a header, and not in the URL path.** The initial
 * design was `/mcp/c/<secret>`, a single paste. But `app/hooks/logger/logger.service.ts`
 * stores `request.url` in the `logs` collection, and `app/hooks/error-log/error-log.service.ts`
 * does the same in the error history; both screens open to any
 * ADMINISTRATOR. The secret in the path would be handed on a plate to every
 * administrator of the installation, besides falling into proxy logs and browser
 * history. The header costs the same paste (`claude mcp add ... --header
 * "Authorization: Bearer ..."`) and does not go through any of those places.
 */
@Service()
export class AiAccessMiddleware {
  constructor(
    private readonly aiAccess: AiAccessService,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * **A single response for every refusal.** A wrong secret, an expired credential,
   * a swapped plane and a deactivated owner come out the same. Telling them apart would turn the
   * endpoint into an oracle, and it is public by nature: whoever has the URL can
   * hit it all day long.
   */
  private unauthorized(t: Translate): HTTPException {
    return HTTPException.Unauthorized(
      t('common.agent_credential_invalid'),
      'AUTHENTICATION_REQUIRED',
    )
  }

  /** A repeated header arrives as an array in Fastify; only the first counts. */
  private secretFromHeader(request: FastifyRequest): string | null {
    const raw = request.headers[AI_ACCESS_HEADER]
    let value: unknown = raw
    if (Array.isArray(raw)) value = raw[0]

    if (typeof value !== 'string') return null
    if (!value.startsWith(AI_ACCESS_SCHEME)) return null

    return value.slice(AI_ACCESS_SCHEME.length).trim() || null
  }

  /**
   * The owner needs to keep being able to enter the environment. Without this, removing
   * someone from an environment would leave their agent still inside — and the agent is
   * indistinguishable from the human in the records, so nobody would see it.
   *
   * The installation MASTER enters without membership, as in all the rest of the system;
   * `request.membership` stays empty on purpose in that case.
   */
  private async attachMembership(
    request: FastifyRequest,
    owner: User,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    if (!request.workspace) return

    const entry = await this.userGroup.enterWorkspace(
      request.workspace._id,
      owner,
    )

    if (entry.admitted) {
      request.membership = entry.membership
      return
    }

    throw this.unauthorized(t)
  }

  handle(): RequestHook {
    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      const secret = this.secretFromHeader(request)

      if (!secret) throw this.unauthorized(t)

      const resolved = await this.aiAccess.resolve(secret)

      // The request plane is decided by the global hook, from the
      // `x-workspace` header, before anything here — and the model is `scoped`,
      // so the lookup by hash already comes out filtered by it: a credential of another
      // plane is simply not found, and `null` (installation) only matches
      // `null`. The command the screen copies already carries the right `X-Workspace`; a
      // client that tampers with it can only be refused.
      if (!resolved) throw this.unauthorized(t)

      await this.attachMembership(request, resolved.user)

      // From here on the request is indistinguishable from one by the owner themselves: the
      // `request.actor` goes through the same schema as the cookie middleware, and it is
      // from it that the authorship of everything the agent creates comes. It was an
      // explicit requirement that there be no AI mark anywhere.
      const parsed = ActorValidator.safeParse({
        id: String(resolved.user._id),
        email: resolved.user.email,
        roles: [UserRoles.resolve(resolved.user)],
        // The account language prevails over `Accept-Language`, as in the
        // cookie session (`backend-fastify.md` §12).
        locale: resolved.user.locale,
      })
      if (!parsed.success) throw this.unauthorized(t)

      const actor = parsed.data
      request.actor = actor
      request.locale = actor.locale

      request.aiAccess = resolved.access

      // No `await`: counting usage cannot delay nor bring down the call.
      void this.touchUsage(String(resolved.access._id))
    }
  }

  /**
   * A background fire. `touch` itself already swallows the exception, but the
   * `try/catch` here is what prevents an unhandled rejection from going up in the
   * process if that ever changes. A failure is silently discarded, as before.
   */
  private async touchUsage(accessId: string): Promise<void> {
    try {
      await this.aiAccess.touch(accessId)
    } catch {
      // contabilizar uso e melhor esforco
    }
  }

  /**
   * Adapter for the route decorator: `onRequest: [...]` is evaluated when the
   * class is decorated, before any instance exists to inject into, so the
   * instance is resolved here, on the call (`backend-fastify.md` §1).
   */
  static hook(): RequestHook {
    return getInstanceByToken(AiAccessMiddleware).handle()
  }
}
