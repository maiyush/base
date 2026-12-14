import { left, right } from '@lowcodejs/shared'
import type { Either, Extension } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { UserRepository } from '#repositories/user/user.repository'
import ExtensionSettingsVisibilityService from '#services/extension-settings-visibility/extension-settings-visibility.service'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type ActiveExtension = Omit<Extension, 'manifestSnapshot'>

type Payload = WithActor
type Response = Either<HTTPException, ActiveExtension[]>

@Service()
export default class AdministratorExtensionActiveUseCase {
  constructor(
    private readonly state: ExtensionStateService,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
    private readonly settingsVisibility: ExtensionSettingsVisibilityService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // `available` is a disk fact and stays in the catalog; `enabled` is the
      // environment's decision, so its filter happens after the merge; filtering in the
      // query would return what the installation decided, not what this environment
      // decided.
      // Without the deleted tables: Row Access Control listed the raw id
      // of a table that no longer exists.
      const merged = await this.state.listMerged({ availableOnly: true })
      const entities = merged.filter((extension) => extension.enabled)

      // Filters by permissions.view: empty = visible to every authenticated
      // user; non-empty = some group of the user's **closure** must
      // be in the list.
      //
      // It was `allowed.includes(request.user.role)`, the last point of the request
      // path that decided by the JWT role. It came from `user.group.slug` at
      // login (`session.service.ts`) and stayed frozen there: only a password change
      // increments `sessionVersion`, so changing someone's group did not change
      // what they saw until the next login. And it only saw the main group --
      // neither `groups[]`, nor `encompasses`, nor the membership, which is where the
      // authority comes from inside an environment.
      const user = await this.users.findActiveView(payload.actor.id)

      // The installation MASTER enters an environment where they are not a member, and there the
      // plane's closure comes back empty. The same bypass as `PermissionMiddleware`.
      const master = await this.userGroup.isMaster(user)
      const slugs = await this.userGroup.resolveGroupSlugs(user)

      const visible = entities.filter((extension) => {
        const allowed = extension.permissions?.view ?? []
        if (allowed.length === 0) return true
        if (master) return true
        return allowed.some((slug) => slugs.has(slug))
      })

      // `tableSettings` is the per-table configuration (in row-access, the matrix
      // of who sees what), and whoever edits it is MANAGE_PLUGINS. The route only requires
      // a session: without this cut any authenticated user read the whole matrix.
      const projected = visible.map<ActiveExtension>((extension) => {
        const { manifestSnapshot: _ignored, ...rest } = extension
        return rest
      })

      return right(
        await this.settingsVisibility.project(projected, payload.actor.id),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/extensions > active][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_EXTENSION_ACTIVE_ERROR',
        ),
      )
    }
  }
}
