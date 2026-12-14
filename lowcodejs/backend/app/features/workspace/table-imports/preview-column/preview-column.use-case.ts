import { left, right, FIELD_TYPE, ImportDelimiters } from '@lowcodejs/shared'
import type { Either, TableImportColumnAnalysis } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableImportNotFoundException } from '#features/workspace/table-imports/_shared.table-import-refusal'
import type { WorkspaceTableImportPreviewColumnPayload } from '#features/workspace/table-imports/table-imports.validator'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import ColumnAnalyzerService from '#services/column-analyzer/column-analyzer.service'
import I18nService from '#services/i18n/i18n.service'
import ImportSessionService from '#services/import-session/import-session.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'

type Payload = WorkspaceTableImportPreviewColumnPayload

type Response = Either<HTTPException, { column: TableImportColumnAnalysis }>

/**
 * Recomputes **one** column when the user changes type or separator at step 3.
 *
 * It exists so as not to reprocess the whole file on each dropdown change --
 * and, more importantly, because the initial analysis did not know whether the column would become
 * Tags: without the separator, the distinct values are the whole cell (`"a,b"`)
 * instead of the tokens.
 */
@Service()
export default class WorkspaceTableImportPreviewColumnUseCase {
  constructor(
    private readonly reader: SpreadsheetReaderService,
    private readonly analyzer: ColumnAnalyzerService,
    private readonly session: ImportSessionService,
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

      const session = await this.session.readSession(document, {
        sheetId: document.selectedSheetId,
        delimiter: document.delimiter,
        headerRowIndex: document.headerRowIndex,
      })
      if (session.kind === 'expired') {
        return left(
          HTTPException.Gone(
            t('table.file_import_file_expired'),
            'FILE_IMPORT_FILE_EXPIRED',
          ),
        )
      }

      if (session.kind === 'header-out-of-range') {
        return left(
          HTTPException.BadRequest(
            t('table.file_import_header_out_of_range'),
            'FILE_IMPORT_HEADER_OUT_OF_RANGE',
          ),
        )
      }

      const { header, data } = session

      const names = this.reader.resolveColumnNames(header)
      const name = names[payload.columnIndex]

      if (!name) {
        return left(
          HTTPException.NotFound(
            t('table.file_import_column_not_found'),
            'FILE_IMPORT_COLUMN_NOT_FOUND',
          ),
        )
      }

      const analyzed = this.analyzer.analyzeColumn(
        data,
        payload.columnIndex,
        name,
      )
      // A token on the wire, a character in here.
      const column = {
        ...analyzed,
        detectedDelimiter: ImportDelimiters.token(analyzed.detectedDelimiter),
      }

      // Only a type with options needs regrouping; for the rest the base analysis already
      // answers, and sweeping the column again would be wasted work.
      if (payload.type !== FIELD_TYPE.DROPDOWN) {
        return right({ column })
      }

      const options = this.analyzer.collectOptions(data, payload.columnIndex, {
        delimiter: ImportDelimiters.char(payload.delimiter),
        normalizeCase: payload.normalizeCase,
      })

      return right({
        column: {
          ...column,
          distinctCount: options.length,
          distinctValues: options,
        },
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/table-imports > preview-column][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_IMPORT_PREVIEW_COLUMN_ERROR',
        ),
      )
    }
  }
}
