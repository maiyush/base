import { type AREA_CAPABILITY } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'
import { getInstanceByToken, Service } from 'fastify-decorators'

import HTTPException from '#exceptions/http.exception'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

import type { RequestHook } from './authentication.middleware'
import { AuthenticationMiddleware } from './authentication.middleware'

/**
 * Guard by area capability. It replaces RoleMiddleware in the system
 * areas: instead of a fixed role, it requires a capability assignable to any
 * group, resolved through the user's group closure. MASTER bypasses;
 * ADMINISTRATOR does not; it only has what its group has.
 */
@Service()
export class PermissionMiddleware {
  constructor(
    private readonly authentication: AuthenticationMiddleware,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  handle(capability: ValueOf<typeof AREA_CAPABILITY>): RequestHook {
    return async (request): Promise<void> => {
      const t = this.i18n.translator(request.locale)
      const user = await this.users.findActiveView(
        this.authentication.requireUserId(request),
      )

      // MASTER through the group closure (not only through the main group) bypasses.
      if (await this.userGroup.isMaster(user)) return

      const capabilities = await this.userGroup.resolveCapabilities(user)

      if (!capabilities.has(capability)) {
        throw HTTPException.Forbidden(
          t('common.insufficient_permission'),
          'FORBIDDEN',
        )
      }
    }
  }

  /**
   * Adapter for the route decorator: `onRequest: [...]` is evaluated when the
   * class is decorated, before any instance exists to inject into, so the
   * instance is resolved here, on the call (`backend-fastify.md` §1).
   */
  static hook(capability: ValueOf<typeof AREA_CAPABILITY>): RequestHook {
    return getInstanceByToken(PermissionMiddleware).handle(capability)
  }
}
