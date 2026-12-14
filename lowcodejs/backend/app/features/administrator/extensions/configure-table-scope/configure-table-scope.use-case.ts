import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Extension,
  ExtensionTableScope,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  extensionScopeException,
  extensionTableScopeException,
} from '#features/administrator/extensions/_shared.extension-refusal'
import { ExtensionPresenter } from '#features/administrator/extensions/extensions.presenter'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { TableRepository } from '#repositories/table/table.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import I18nService from '#services/i18n/i18n.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'

type Payload = Merge<
  Readonly<{
    _id: string
    tableScope: ExtensionTableScope
  }>,
  WithLocale
>
type Response = Either<HTTPException, Extension>

@Service()
export default class AdministratorExtensionConfigureTableScopeUseCase {
  constructor(
    private readonly extensions: ExtensionRepository,
    private readonly states: ExtensionWorkspaceStateRepository,
    private readonly state: ExtensionStateService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute({ locale, _id, tableScope }: Payload): Promise<Response> {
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

      const scoped = extension.ensureTableScoped()
      if (scoped.isLeft())
        return left(extensionTableScopeException(t, scoped.value))

      // `tableIds` are ids of `Table`, which is scoped; storing them in the catalog
      // made environment B read ids of A's tables. The registered guard says whether it
      // knows how to enforce "all tables" (`scopeTo`).
      const guard = this.rowAccessGuard.getGuard(extension.pluginKey)
      let supportsScopeAll = true
      if (guard) supportsScopeAll = guard.supportsScopeAll

      const state = await this.states.findFor(extension)
      const changed = state.scopeTo(tableScope, { supportsScopeAll })
      if (changed.isLeft())
        return left(extensionScopeException(t, changed.value))

      // An id that is not a table of this environment was stored as it came. The collection
      // is scoped, so a table of another environment counts as non-existent; the
      // trash does not count (the table comes back, and the binding with it).
      const ids = [...new Set(changed.value.tableScope.tableIds)]
      const found = await this.tables.existingIds(ids)
      if (found.size !== ids.length) {
        return left(
          HTTPException.NotFound(
            t('extension.scope_table_not_found'),
            'TABLE_NOT_FOUND',
            { tableIds: t('extension.field_error_tables_of_workspace') },
          ),
        )
      }

      await this.states.save(changed.value)

      return right(
        await this.state.mergeOne(ExtensionPresenter.catalog(extension)),
      )
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/extensions > configure-table-scope][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('extension.configure_table_scope_error'),
          'ADMINISTRATOR_EXTENSION_CONFIGURE_TABLE_SCOPE_ERROR',
        ),
      )
    }
  }
}
