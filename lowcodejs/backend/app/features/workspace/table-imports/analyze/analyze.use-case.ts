import { left, right, ImportDelimiters } from '@lowcodejs/shared'
import type { Either, TableImportColumnAnalysis } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { tableImportNotFoundException } from '#features/workspace/table-imports/_shared.table-import-refusal'
import type { WorkspaceTableImportAnalyzePayload } from '#features/workspace/table-imports/table-imports.validator'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import ColumnAnalyzerService from '#services/column-analyzer/column-analyzer.service'
import I18nService from '#services/i18n/i18n.service'
import ImportSessionService from '#services/import-session/import-session.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { RAW_ROWS_LIMIT } from '#services/spreadsheet-reader/spreadsheet-reader.service'

type Payload = WorkspaceTableImportAnalyzePayload

type Response = Either<
  HTTPException,
  {
    suggestedName: string
    columnCount: number
    dataRowCount: number
    columns: TableImportColumnAnalysis[]
    previewRows: string[][]
    /**
     * The first raw rows **of the analyzed sheet**: the header selector
     * of step 2 read those of the upload, which are of the first sheet.
     */
    rawRows: string[][]
  }
>

@Service()
export default class WorkspaceTableImportAnalyzeUseCase {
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
      const tableImport = await this.tableImports.findOwned({
        id: payload.importId,
        owner: payload.actor.id,
      })

      if (!tableImport) return left(tableImportNotFoundException(t))

      const document = tableImport.snapshot()

      const sheetId = payload.sheetId ?? document.selectedSheetId

      const session = await this.session.readSession(document, {
        sheetId,
        // The body carries a token; the reader works with the character.
        delimiter:
          ImportDelimiters.char(payload.delimiter) ?? document.delimiter,
        headerRowIndex: payload.headerRowIndex,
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
            { headerRowIndex: t('table.field_error_header_row') },
          ),
        )
      }

      const { read, header, data } = session

      const names = this.reader.resolveColumnNames(header)

      const columns = this.analyzer
        .analyze({ rows: data, names })
        .map((column) => ({
          ...column,
          detectedDelimiter: ImportDelimiters.token(column.detectedDelimiter),
        }))

      tableImport.recordReading({
        selectedSheetId: sheetId,
        delimiter: read.delimiter,
        encoding: read.encoding,
        headerRowIndex: payload.headerRowIndex,
        totalRows: data.length,
      })
      await this.tableImports.saveReading(tableImport)

      return right({
        suggestedName: this.suggestName(document.file.name),
        columnCount: names.length,
        dataRowCount: data.length,
        columns,
        previewRows: data.slice(0, RAW_ROWS_LIMIT),
        rawRows: read.rows.slice(0, RAW_ROWS_LIMIT),
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/table-imports > analyze][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_IMPORT_ANALYZE_ERROR',
        ),
      )
    }
  }

  /**
   * `fictional-creature.csv` -> `Fictional creature`.
   *
   * It is only a suggestion: step 2 lets the user change it. That is why it does not go through
   * slugify -- what they need to read is a name, not an identifier.
   */
  private suggestName(filename: string): string {
    const withoutExtension = filename.replace(/\.[^.]+$/, '')
    const spaced = withoutExtension
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

    if (!spaced) return 'Nova tabela'

    return spaced.charAt(0).toLocaleUpperCase('pt-BR').concat(spaced.slice(1))
  }
}
