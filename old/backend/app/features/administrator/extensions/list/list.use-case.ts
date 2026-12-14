import { left, right } from '@lowcodejs/shared'
import type { Either, Extension } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import ExtensionSettingsVisibilityService from '#services/extension-settings-visibility/extension-settings-visibility.service'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import I18nService from '#services/i18n/i18n.service'

type Payload = WithActor
type Response = Either<HTTPException, Extension[]>

/**
 * There is no extension create nor delete: the registry is populated only by the loader
 * at boot, which also keeps `available` (a manifest that vanished from the disk becomes
 * `available: false` on the next boot).
 */
@Service()
export default class AdministratorExtensionListUseCase {
  constructor(
    private readonly state: ExtensionStateService,
    private readonly settingsVisibility: ExtensionSettingsVisibilityService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The catalog belongs to the installation; `enabled`/`tableScope`/`tableSettings` come
      // from the current environment. A table deleted before the `table.removed`
      // subscriber may still be in the stored state: the screen does not see it.
      // `tableSettings` only for whoever administers it (MANAGE_PLUGINS or MASTER);
      // the route requires MANAGE_TOOLS.
      return right(
        await this.settingsVisibility.project(
          await this.state.listMerged({}),
          payload.actor.id,
        ),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/extensions > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_EXTENSION_LIST_ERROR',
        ),
      )
    }
  }
}
