import { left, right } from '@lowcodejs/shared'
import type { Actor, Either, Extension } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { extensionSwitchException } from '#features/administrator/extensions/_shared.extension-refusal'
import { ExtensionPresenter } from '#features/administrator/extensions/extensions.presenter'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import ExtensionSettingsVisibilityService from '#services/extension-settings-visibility/extension-settings-visibility.service'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import I18nService from '#services/i18n/i18n.service'

type Payload = Readonly<{ _id: string; enabled: boolean; actor: Actor }>
type Response = Either<HTTPException, Extension>

@Service()
export default class AdministratorExtensionToggleUseCase {
  constructor(
    private readonly extensions: ExtensionRepository,
    private readonly states: ExtensionWorkspaceStateRepository,
    private readonly state: ExtensionStateService,
    private readonly settingsVisibility: ExtensionSettingsVisibilityService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Turning off the extension silently deleted the row guard of the tables bound to
   * it, and the route requires only `MANAGE_TOOLS` -- it was the cheapest trigger
   * of C19. The guard only leaves after the operator unbinds the scope
   * (`PATCH /extensions/:_id/table-scope` with `mode: 'none'`), which is a
   * `MANAGE_PLUGINS` action and says what it is doing (`switchTo`).
   */
  async execute({ _id, enabled, actor }: Payload): Promise<Response> {
    const t = this.i18n.translator(actor.locale)
    try {
      const extension = await this.extensions.findLiveById(_id)

      if (!extension) {
        return left(
          HTTPException.NotFound(
            t('extension.not_found'),
            'EXTENSION_NOT_FOUND',
          ),
        )
      }

      // Stores in the environment state, not in the catalog: turning on in A cannot
      // turn on in B.
      const state = await this.states.findFor(extension)
      const switched = state.switchTo(enabled, {
        available: extension.available,
        plugin: extension.isPlugin,
      })
      if (switched.isLeft())
        return left(extensionSwitchException(t, switched.value))

      await this.states.save(switched.value)

      // Same cut as the list: the toggle also answers MANAGE_TOOLS.
      const updated = await this.state.mergeOne(
        ExtensionPresenter.catalog(extension),
      )
      const [projected = updated] = await this.settingsVisibility.project(
        [updated],
        actor.id,
      )
      return right(projected)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/extensions > toggle][error]')
      return left(
        HTTPException.InternalServerError(
          t('extension.toggle_extension_error'),
          'ADMINISTRATOR_EXTENSION_TOGGLE_ERROR',
        ),
      )
    }
  }
}
