import { left, right } from '@lowcodejs/shared'
import type { Either, RowGuardSettings, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { extensionBulkSettingsException } from '#features/administrator/extensions/_shared.extension-refusal'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { TableRepository } from '#repositories/table/table.repository'
import I18nService from '#services/i18n/i18n.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

type Payload = Merge<
  Readonly<{
    _id: string
    tableSettings: Readonly<Record<string, RowGuardSettings>>
  }>,
  WithLocale
>

type Output = {
  applied: number
  skipped: number
  errors: string[]
}

type Response = Either<HTTPException, Output>

@Service()
export default class AdministratorExtensionBulkConfigureTableSettingsUseCase {
  constructor(
    private readonly guards: RowAccessGuardService,
    private readonly extensions: ExtensionRepository,
    private readonly states: ExtensionWorkspaceStateRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute({ locale, _id, tableSettings }: Payload): Promise<Response> {
    const t = this.i18n.translator(locale)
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

      // A plugin that declares itself row-access-guard in the manifest (`placement`).
      const configurable = extension.ensureBulkConfigurable()
      if (configurable.isLeft())
        return left(extensionBulkSettingsException(t, configurable.value))

      // The guard comes from the registry by the plugin key, and not from an import of the
      // concrete class: the settings schema and `onTableBound` belong to the guard,
      // and what knows which guard it is is the registration it signed itself at boot.
      const guard = this.guards.getGuard(extension.pluginKey)

      if (!guard) {
        return left(
          HTTPException.BadRequest(
            t('extension.guard_not_registered'),
            'GUARD_NOT_REGISTERED',
          ),
        )
      }

      let applied = 0
      let skipped = 0
      const errors: string[] = []
      const appliedTableIds: string[] = []

      for (const [tableId, rawSettings] of Object.entries(tableSettings)) {
        // The table is read before any write: an id that does not exist (or
        // is in the trash) stored orphan settings and entered `tableScope`
        // counted as applied.
        const table = await this.tables.activeDetail(tableId)

        if (!table) {
          errors.push(`tableId=${tableId}: tabela não encontrada`)
          skipped++
          continue
        }

        // The guard itself is what checks and normalizes: the schema is its own.
        const checked = guard.checkSettings?.(rawSettings)

        if (checked?.isLeft()) {
          errors.push(`tableId=${tableId}: ${checked.value.join('; ')}`)
          skipped++
          continue
        }

        // Persists in the **environment** state: the key is a `Table` id, which
        // only exists in here. Stored before `onTableBound`, and re-read on
        // each table: the guard may touch the state when binding.
        let settingsRecord: RowGuardSettings = { ...rawSettings }
        if (checked?.isRight()) settingsRecord = checked.value
        const state = await this.states.findFor(extension)
        state.configureTable(tableId, settingsRecord)
        await this.states.save(state)

        const bindResult = await guard.onTableBound(t, table, settingsRecord)
        if (bindResult.isLeft()) {
          errors.push(`tableId=${tableId}: ${bindResult.value.message}`)
          skipped++
          continue
        }

        appliedTableIds.push(tableId)
        applied++
      }

      // Binds explicitly via tableScope.mode='specific'. Without that, the
      // tableScope default 'all' would make RowAccessGuardService ignore the
      // guard (supportsScopeAll=false) and/or affect unconfigured tables.
      if (appliedTableIds.length > 0) {
        const state = await this.states.findFor(extension)
        state.bindTables(appliedTableIds)
        await this.states.save(state)
      }

      return right({ applied, skipped, errors })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/extensions > bulk-configure-table-settings][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('extension.bulk_configure_table_settings_error'),
          'ADMINISTRATOR_EXTENSION_BULK_CONFIGURE_TABLE_SETTINGS_ERROR',
        ),
      )
    }
  }
}
