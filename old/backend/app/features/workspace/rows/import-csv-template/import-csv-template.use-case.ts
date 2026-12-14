import type { Readable } from 'node:stream'

import { left, right, FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  ValueOf,
  Merge,
  WorkspaceRowImportCsvTemplatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { DateFormat } from '#core/date-format'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { TableRepository } from '#repositories/table/table.repository'
import type { CsvRow } from '#services/csv-export/csv-export.service'
import CsvExportService from '#services/csv-export/csv-export.service'
import I18nService from '#services/i18n/i18n.service'

type Payload = Merge<WorkspaceRowImportCsvTemplatePayload, WithLocale>

type Response = Either<HTTPException, { stream: Readable; filename: string }>

type FieldType = ValueOf<typeof FIELD_TYPE>
type FieldFormat = ValueOf<typeof FIELD_FORMAT>

/**
 * Types the import does not read: the worker discards them (`FieldService.coerce`
 * returns `undefined` for FILE and FIELD_GROUP), or the value does not exist in a
 * cell -- HTML_CONTENT is fixed form text, REACTION and EVALUATION belong
 * to whoever reads the record. In the template they only became a useless column.
 *
 * USER and USER_GROUP stay: they become importable in another piece of work.
 */
const NON_IMPORTABLE_TYPES: ReadonlySet<FieldType> = new Set<FieldType>([
  FIELD_TYPE.FILE,
  FIELD_TYPE.FIELD_GROUP,
  FIELD_TYPE.HTML_CONTENT,
  FIELD_TYPE.REACTION,
  FIELD_TYPE.EVALUATION,
])

/** The short text example by format: what the import validation accepts. */
const TEXT_SHORT_EXAMPLE_BY_FORMAT: Readonly<
  Partial<Record<FieldFormat, string>>
> = {
  [FIELD_FORMAT.ALPHA_NUMERIC]: 'Exemplo',
  [FIELD_FORMAT.INTEGER]: '10',
  [FIELD_FORMAT.DECIMAL]: '1234,56',
  [FIELD_FORMAT.URL]: 'https://exemplo.com',
  [FIELD_FORMAT.EMAIL]: 'nome@exemplo.com',
  [FIELD_FORMAT.PHONE]: '(11) 91234-5678',
  [FIELD_FORMAT.CPF]: '123.456.789-09',
  [FIELD_FORMAT.CNPJ]: '11.222.333/0001-81',
  // An example password in a file that circulates is an invitation to reuse it.
  [FIELD_FORMAT.PASSWORD]: '',
}

/** The date example is fixed: the time zone of whoever downloads does not change the template. */
const EXAMPLE_BY_TYPE: Readonly<
  Partial<Record<FieldType, (field: Field) => string>>
> = {
  [FIELD_TYPE.TEXT_SHORT]: (field) => {
    if (!field.format) return 'Exemplo'
    return TEXT_SHORT_EXAMPLE_BY_FORMAT[field.format] ?? 'Exemplo'
  },
  [FIELD_TYPE.TEXT_LONG]: () => 'Exemplo',
  // `dd/MM/yyyy` is the first format the import reads, in any display format
  // of the field; a field with time carries the time along.
  [FIELD_TYPE.DATE]: (field) => {
    if (DateFormat.isDateOnlyMask(field.format)) return '31/12/2026'
    return '31/12/2026 14:30:00'
  },
  // The import matches the option by label.
  [FIELD_TYPE.DROPDOWN]: (field) => field.dropdown?.[0]?.label ?? '',
  // The root node: its path is the label itself, and the import matches by it.
  [FIELD_TYPE.CATEGORY]: (field) => field.category?.[0]?.label ?? '',
}

/**
 * The import CSV: a header with the configured fields the import reads
 * (without the natives, which the platform fills, and without the non-importable ones) and one
 * example row per field, for whoever fills it to see the expected format.
 */
@Service()
export default class WorkspaceRowImportCsvTemplateUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly csvExport: CsvExportService,
    private readonly i18n: I18nService,
  ) {}

  /** A template column: a configured (non-native) field the import reads. */
  isTemplateField(field: Field): boolean {
    if (field.native || field.trashed) return false
    return !NON_IMPORTABLE_TYPES.has(field.type)
  }

  /**
   * The column example value, in the shape the import reads. A type without a safe
   * example (relationship, user, group) stays empty: an empty cell does not touch the
   * field.
   */
  templateExample(field: Field): string {
    const example = EXAMPLE_BY_TYPE[field.type]
    if (!example) return ''
    return example(field)
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      const templateFields = table.fields.filter((field) =>
        this.isTemplateField(field),
      )
      const fields = this.csvExport.columns(templateFields)

      const example: CsvRow = {}
      for (const field of templateFields) {
        example[field.slug] = this.templateExample(field)
      }

      const source: CsvRow[] = []
      if (templateFields.length > 0) source.push(example)

      return right({
        stream: this.csvExport.buildStream({ source, fields }),
        filename: this.csvExport.filename(`template-${payload.slug}`),
      })
    } catch (error) {
      const known = ErrorTranslation.knownException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[workspace/rows > import-csv-template][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'WORKSPACE_ROW_IMPORT_CSV_TEMPLATE_ERROR',
        ),
      )
    }
  }
}
