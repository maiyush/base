import { Readable } from 'node:stream'

import stringFormatter from '@json2csv/formatters/string.js'
import { AsyncParser } from '@json2csv/node'
import type { CsvRow, Field } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { ParamMessage } from '#core/i18n'
import { DateContract } from '#services/date/date.contract'
import SlugService from '#services/slug/slug.service'

export type { CsvRow } from '@lowcodejs/shared'

export const EXPORT_CSV_LIMIT = 500_000

export class ExportLimitExceededError extends Error {
  override readonly cause = 'EXPORT_LIMIT_EXCEEDED'

  constructor(readonly limit: number = EXPORT_CSV_LIMIT) {
    super(
      `Resultado excede o limite máximo de ${limit.toLocaleString('pt-BR')} linhas para exportação.`,
    )
  }
}

export type CsvField = { readonly label: string; readonly value: string }

/** Fetches a page of records. Receives the original use-case payload. */
export type CsvBatchFetcher<TPayload, TEntity> = (
  payload: TPayload,
  page: number,
  perPage: number,
) => Promise<Array<TEntity>>

export type CsvBatchOptions<TPayload, TEntity> = {
  readonly payload: TPayload
  readonly fetchBatch: CsvBatchFetcher<TPayload, TEntity>
  readonly batchSize?: number
  readonly limit?: number
}

export type CsvStreamOptions<TRow extends CsvRow> = {
  /** A database cursor, or a list built in memory (`Readable.from` accepts both). */
  readonly source: AsyncIterable<TRow> | Iterable<TRow>
  readonly fields: ReadonlyArray<CsvField>
  readonly delimiter?: string
}

const DEFAULT_BATCH_SIZE = 1000
const FILENAME_FALLBACK = 'export'

/**
 * A cell starting with one of these becomes a formula when the CSV is opened in Excel,
 * LibreOffice or Sheets. TAB and CR are included because the spreadsheet eats them before
 * deciding what the cell is.
 */
const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@', '\t', '\r'])

/** A signed number: `-5`, `+3,14`. It is not a formula, and gets no apostrophe. */
const PLAIN_NUMBER = /^[+-]?\d+([.,]\d+)?$/

/** Streaming CSV export, without loading the whole collection into memory. */
@Service()
export default class CsvExportService {
  constructor(
    private readonly slugService: SlugService,
    private readonly dateService: DateContract,
  ) {}

  /**
   * Neutralizes formula injection by prefixing the cell with an apostrophe.
   *
   * The CSV content comes from the audit log and from table rows: the attacker
   * writes the cell, and `=HYPERLINK(...)` or `=IMPORTXML(...)` exfiltrate data from the
   * spreadsheet of whoever opens the file. The apostrophe is the marker spreadsheets
   * understand as "this is text"; it does not show in the cell.
   *
   * Signed numbers are left out: `-5` is not a formula, and prefixing it would break the
   * sum of whoever opens the export. A date (`2026-08-28`) does not start with a trigger.
   *
   * Static: a pure decision about the cell, exercised without a container.
   */
  escapeCsvFormula(value: string): string {
    if (value.length === 0) return value
    if (!FORMULA_TRIGGERS.has(value.charAt(0))) return value
    if (PLAIN_NUMBER.test(value)) return value

    return `'${value}`
  }

  /**
   * A stored value of unknown shape as one cell: a list joins with `; `, and
   * `labels` swaps an id for its name (dropdown options). Nothing stored is an
   * empty cell.
   */
  joinedText(value: unknown, labels: ReadonlyMap<string, string>): string {
    let items: unknown[] = [value]
    if (Array.isArray(value)) items = value
    return items
      .filter((item) => item !== undefined && item !== null)
      .map((item) => {
        if (typeof item === 'string') return labels.get(item) ?? item
        if (typeof item === 'number' || typeof item === 'boolean')
          return String(item)
        return JSON.stringify(item)
      })
      .join('; ')
  }

  /** The lib default formatter, with the neutralization before quoting. */
  private formulaSafeString(): (value: string) => string {
    const quote = stringFormatter()
    return (value) => quote(this.escapeCsvFormula(value))
  }

  /** The CSV columns from the fields: label = name, value = slug. */
  columns(
    fields: ReadonlyArray<Pick<Field, 'name' | 'slug'>>,
  ): Array<CsvField> {
    return fields.map((field) => ({ label: field.name, value: field.slug }))
  }

  /** Standardized file name: `<prefixo>-YYYY-MM-DD.csv`. */
  filename(prefix: string, date?: Date): string {
    const safePrefix = this.slugService.normalize(prefix) || FILENAME_FALLBACK
    return `${safePrefix}-${this.dateService.isoDate(date ?? this.dateService.now())}.csv`
  }

  /**
   * Iterates records in sequential batches. The cap of `limit` rows is defense
   * in depth; the use-case must check `count()` before, to fail early
   * with 422 instead of in the middle of the stream.
   */
  async *iterateInBatches<TPayload, TEntity>(
    options: CsvBatchOptions<TPayload, TEntity>,
  ): AsyncGenerator<TEntity> {
    const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE
    const limit = options.limit ?? EXPORT_CSV_LIMIT
    let page = 1
    let emitted = 0

    while (true) {
      const batch = await options.fetchBatch(options.payload, page, batchSize)
      if (batch.length === 0) break

      for (const item of batch) {
        if (emitted >= limit) throw new ExportLimitExceededError(limit)
        emitted++
        yield item
      }

      if (batch.length < batchSize) break
      page += 1
    }
  }

  /** CSV stream with UTF-8 BOM and header, from the async source. */
  buildStream<TRow extends CsvRow>(options: CsvStreamOptions<TRow>): Readable {
    const parser = new AsyncParser({
      // json2csv types the list as mutable; the copy is what it receives.
      fields: [...options.fields],
      withBOM: true,
      header: true,
      delimiter: options.delimiter ?? ',',
      defaultValue: '',
      // Also in the header: the column name is the field label, written in the
      // low-code by whoever creates the table.
      formatters: {
        string: this.formulaSafeString(),
        header: this.formulaSafeString(),
      },
    })

    // `AsyncParser.parse` dispatches an AsyncIterable as a single object (internal bug
    // of the lib), so we convert to an objectMode Readable first.
    const input = Readable.from(options.source, { objectMode: true })
    // `parse` returns JSON2CSVNodeTransform, which extends Transform -> Readable.
    return parser.parse(input)
  }

  /**
   * Does `count()` exceed the cap? The use-case refuses before opening the stream, with
   * the 422 `EXPORT_LIMIT_EXCEEDED` written in it (the literal lives in the use-case,
   * where `openapi:generate` reads it).
   */
  exceedsLimit(total: number): boolean {
    return total > EXPORT_CSV_LIMIT
  }

  /**
   * Is the error the `ExportLimitExceededError` thrown in the middle of the stream (defense in
   * depth of `iterateInBatches`)? Any other error the caller treats
   * as an internal error.
   */
  isLimitError(error: unknown): boolean {
    return error instanceof ExportLimitExceededError
  }

  /** The message of the cap 422, the same on both paths. */
  limitMessage(): ParamMessage {
    // Number: comes out formatted in the reader language, as toLocaleString did.
    return {
      key: 'common.csv_export_limit',
      params: { limit: EXPORT_CSV_LIMIT },
    }
  }
}
