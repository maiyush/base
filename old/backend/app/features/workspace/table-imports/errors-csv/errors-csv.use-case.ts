import type { Readable } from 'node:stream'

import { left, right } from '@lowcodejs/shared'
import type { Either, CsvRow } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableImportNotFoundException } from '#features/workspace/table-imports/_shared.table-import-refusal'
import type { WorkspaceTableImportErrorsCsvPayload } from '#features/workspace/table-imports/table-imports.validator'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import CsvExportService from '#services/csv-export/csv-export.service'
import { type CsvField } from '#services/csv-export/csv-export.service'
import I18nService from '#services/i18n/i18n.service'

type Payload = WorkspaceTableImportErrorsCsvPayload

type Response = Either<HTTPException, Readable>

const FIELDS: CsvField[] = [
  { label: 'Linha', value: 'row' },
  { label: 'Campo', value: 'column' },
  { label: 'Valor', value: 'value' },
  { label: 'Motivo', value: 'reason' },
]

/**
 * The report of the rows that did not get in.
 *
 * It comes out as a stream through `CsvExportService` like every export of the project, even
 * though the list is short (a ceiling of a thousand rows in the worker): it is the same BOM, the same
 * `Content-Disposition` and the same file name as the other exports.
 */
@Service()
export default class WorkspaceTableImportErrorsCsvUseCase {
  constructor(
    private readonly csvExport: CsvExportService,
    private readonly tableImports: TableImportRepository,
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

      const source: CsvRow[] = document.failures.map((failure) => ({
        row: String(failure.row),
        column: failure.column ?? '',
        value: failure.value ?? '',
        reason: failure.reason,
      }))

      return right(this.csvExport.buildStream({ source, fields: FIELDS }))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/table-imports > errors-csv][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_IMPORT_ERRORS_CSV_ERROR',
        ),
      )
    }
  }
}
