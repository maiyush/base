import { ROLE } from '@lowcodejs/shared'
import { getInstanceByToken, Service } from 'fastify-decorators'

import HTTPException from '#exceptions/http.exception'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

import type { RequestHook } from './authentication.middleware'
import { AuthenticationMiddleware } from './authentication.middleware'

/**
 * The roles this middleware knows how to decide — and only them.
 *
 * The implementation resolves `MASTER` through `isMaster` and `ADMINISTRATOR` through
 * `isPrivileged`; `MANAGER` and `REGISTERED` have no branch. While the type was
 * the whole union, `RoleMiddleware.hook([ROLE.MANAGER])` compiled, passed
 * `boot:check` and silently denied everyone. Narrowing here makes the
 * compiler enforce it.
 */
export type Role = typeof ROLE.MASTER | typeof ROLE.ADMINISTRATOR

/**
 * Guard by system role, resolved through the **group closure** (main +
 * additional + encompassed), not through the JWT `role`, which only reflects the main
 * group. That way a MASTER/ADMINISTRATOR through an additional group is recognized.
 */
@Service()
export class RoleMiddleware {
  constructor(
    private readonly authentication: AuthenticationMiddleware,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  handle(allowedRoles: ReadonlyArray<Role>): RequestHook {
    const allowed = new Set(allowedRoles)

    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      const user = await this.users.findActiveView(
        this.authentication.requireUserId(request),
      )

      // The role through the group closure, not through the JWT `role`, which only reflects the
      // main group. `[MASTER]` requires isMaster; any set with ADMINISTRATOR accepts
      // isPrivileged (MASTER or ADMINISTRATOR).
      if (allowed.has(ROLE.ADMINISTRATOR)) {
        if (await this.userGroup.isPrivileged(user)) return
      } else if (allowed.has(ROLE.MASTER)) {
        if (await this.userGroup.isMaster(user)) return
      }

      throw HTTPException.Forbidden(
        t('common.insufficient_permission'),
        'FORBIDDEN',
      )
    }
  }

  /**
   * Adapter for the route decorator: `onRequest: [...]` is evaluated when the
   * class is decorated, before any instance exists to inject into, so the
   * instance is resolved here, on the call (`backend-fastify.md` §1).
   */
  static hook(allowedRoles: ReadonlyArray<Role>): RequestHook {
    return getInstanceByToken(RoleMiddleware).handle(allowedRoles)
  }
}
