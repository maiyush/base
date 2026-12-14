import {
  left,
  right,
  ImportDelimiters,
  STORAGE_OPTIMIZATION,
  TABLE_IMPORT_EXTENSION,
  FILE_IMPORT_MAX_SIZE,
} from '@lowcodejs/shared'
import type {
  Either,
  TableImportSheet,
  TTableImportDelimiter,
  Merge,
  TTableImportExtension,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { TableImport } from '#domain/table-import/table-import.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import I18nService from '#services/i18n/i18n.service'
import SpreadsheetReaderService from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { RAW_ROWS_LIMIT } from '#services/spreadsheet-reader/spreadsheet-reader.service'
import { StorageContract } from '#services/storage/storage.contract'

/** The file comes from the multipart, which does not go through a body validator. */
type Payload = Merge<
  {
    readonly buffer: Buffer
    readonly originalName: string
    readonly mimetype: string
  },
  WithActor
>

type Response = Either<
  HTTPException,
  {
    importId: string
    file: { name: string; size: number; extension: TTableImportExtension }
    sheets: TableImportSheet[]
    /** A token, not the character. See `TABLE_IMPORT_DELIMITER`. */
    delimiter: TTableImportDelimiter | null
    encoding: string
    /** File rows up to the import ceiling; reading stops at it. */
    totalRows: number
    /** The file exceeds the ceiling: the rows after it do not go in. */
    truncated: boolean
    /** The first **raw** rows, without interpreting a header. */
    rawRows: string[][]
  }
>

/**
 * The extension decides the parser, and not the mimetype: a browser sends a spreadsheet sometimes
 * as `application/vnd.openxmlformats-...`, sometimes as `application/octet-stream`,
 * and a CSV exported from Excel arrives as `application/vnd.ms-excel`.
 */
const EXTENSION_BY_SUFFIX = {
  csv: TABLE_IMPORT_EXTENSION.CSV,
  xlsx: TABLE_IMPORT_EXTENSION.XLSX,
} as const

@Service()
export default class WorkspaceTableImportUploadUseCase {
  constructor(
    private readonly reader: SpreadsheetReaderService,
    private readonly storage: StorageContract,
    private readonly tableImports: TableImportRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * The suffix is any string coming from the file name; without this guard the
   * map access would require an `as` -- and here it would lie, because the value
   * may in fact not be in the map.
   */
  private isSupportedSuffix(
    suffix: string,
  ): suffix is keyof typeof EXTENSION_BY_SUFFIX {
    return Object.hasOwn(EXTENSION_BY_SUFFIX, suffix)
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const suffix = payload.originalName.split('.').pop()?.toLowerCase() ?? ''

      // `.xls` deserves its own message: it is the error the user can
      // solve on their own, and "invalid format" does not say how.
      if (suffix === 'xls') {
        return left(
          HTTPException.BadRequest(
            t('table.legacy_xls_not_supported'),
            'LEGACY_XLS_NOT_SUPPORTED',
            { file: t('table.field_error_save_as_xlsx') },
          ),
        )
      }

      if (!this.isSupportedSuffix(suffix)) {
        return left(
          HTTPException.BadRequest(
            t('table.invalid_file_extension'),
            'INVALID_FILE_EXTENSION',
            { file: t('table.field_error_csv_or_xlsx') },
          ),
        )
      }

      const extension = EXTENSION_BY_SUFFIX[suffix]

      // The kernel's multipart ceiling is global (200 MB) and does not serve here: the
      // feature limit is checked over the already read buffer.
      if (payload.buffer.byteLength > FILE_IMPORT_MAX_SIZE) {
        return left(
          HTTPException.BadRequest(
            t('table.file_too_large'),
            'FILE_TOO_LARGE',
            {
              file: t('table.field_error_file_too_large'),
            },
          ),
        )
      }

      if (payload.buffer.byteLength === 0) {
        return left(
          HTTPException.BadRequest(t('common.file_empty'), 'EMPTY_FILE', {
            file: t('table.field_error_file_empty'),
          }),
        )
      }

      // The 25 MB cap above is on the compressed file: an `.xlsx` is a zip,
      // and a deflate bomb under it inflates to gigabytes inside ExcelJS.
      if (
        extension === TABLE_IMPORT_EXTENSION.XLSX &&
        (await this.reader.xlsxInflatesTooMuch(payload.buffer))
      ) {
        return left(
          HTTPException.BadRequest(
            t('table.spreadsheet_too_large'),
            'FILE_TOO_LARGE',
            { file: t('table.field_error_spreadsheet_too_large') },
          ),
        )
      }

      const preview = await this.reader.read({
        buffer: payload.buffer,
        extension,
        limit: RAW_ROWS_LIMIT,
      })

      if (extension === TABLE_IMPORT_EXTENSION.CSV && !preview.delimiter) {
        return left(
          HTTPException.BadRequest(
            t('table.delimiter_not_detected'),
            'DELIMITER_NOT_DETECTED',
            {
              file: t('table.field_error_delimiter'),
            },
          ),
        )
      }

      if (preview.rows.length === 0) {
        return left(
          HTTPException.BadRequest(t('table.empty_file'), 'EMPTY_FILE', {
            file: t('table.field_error_no_rows'),
          }),
        )
      }

      // `SKIPPED`: a spreadsheet is not an image, and the WebP conversion queue
      // has nothing to do with it.
      const storageId = await this.storage.saveBuffer({
        buffer: payload.buffer,
        originalName: payload.originalName,
        mimetype: payload.mimetype,
        ownerId: payload.actor.id,
        optimization: STORAGE_OPTIMIZATION.SKIPPED,
      })

      const file = {
        name: payload.originalName,
        size: payload.buffer.byteLength,
        extension,
      }

      const tableImport = TableImport.create({
        id: this.tableImports.nextId(),
        owner: payload.actor.id,
        file,
        storage: storageId,
        sheets: preview.sheets,
        delimiter: preview.delimiter,
        encoding: preview.encoding,
        // The final count of data rows only exists after the user
        // chooses the header, at step 2. Here it is the raw total of the file, up to the ceiling.
        totalRows: preview.totalRows,
      })
      await this.tableImports.create(tableImport)

      return right({
        importId: tableImport.id,
        file,
        sheets: preview.sheets,
        delimiter: ImportDelimiters.token(preview.delimiter),
        encoding: preview.encoding,
        totalRows: preview.totalRows,
        truncated: preview.truncated,
        rawRows: preview.rows,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[workspace/table-imports > upload][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_TABLE_IMPORT_UPLOAD_ERROR',
        ),
      )
    }
  }
}
