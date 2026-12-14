import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableImportNotFoundException } from '#features/workspace/table-imports/_shared.table-import-refusal'
import {
  TableImportPresenter,
  type TableImportStatusView,
} from '#features/workspace/table-imports/table-imports.presenter'
import type { WorkspaceTableImportErrorsCsvPayload } from '#features/workspace/table-imports/table-imports.validator'
import { TableRepository } from '#repositories/table/table.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import I18nService from '#services/i18n/i18n.service'

type Payload = WorkspaceTableImportErrorsCsvPayload

type Response = Either<HTTPException, TableImportStatusView>

/**
 * The progress read from the document.
 *
 * It is the socket counterpart, not a replacement: the socket serves the open tab, and this
 * route serves whoever closed the browser halfway and came back -- and the reload of the
 * screen itself, which needs an initial state before the first event.
 */
@Service()
export default class WorkspaceTableImportStatusUseCase {
  constructor(
    private readonly tableImports: TableImportRepository,
    private readonly tables: TableRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const document = await this.tableImports.detailOwned({
        id: payload.importId,
        owner: payload.actor.id,
      })

      if (!document) return left(tableImportNotFoundException(t))

      let tableSlug: string | null = null
      if (document.table) tableSlug = await this.tables.slugOf(document.table)

      return right(TableImportPresenter.status(document, tableSlug))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/table-imports > status][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_IMPORT_STATUS_ERROR',
        ),
      )
    }
  }
}
