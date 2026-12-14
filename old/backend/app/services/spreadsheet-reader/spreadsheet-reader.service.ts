import { isUtf8 } from 'node:buffer'
import { Readable } from 'node:stream'

import { TABLE_IMPORT_EXTENSION } from '@lowcodejs/shared'
import type { TableImportSheet, TTableImportExtension } from '@lowcodejs/shared'
import csv from 'csv-parser'
import ExcelJS from 'exceljs'
import { Service } from 'fastify-decorators'
import JSZip from 'jszip'

/** Delimiters tested in CSV detection, in tie-break order. */
export const CSV_DELIMITERS = [',', ';', '\t', '|'] as const

/** Cap of data rows per import. */
export const FILE_IMPORT_ROW_LIMIT = 50_000

/**
 * Cap of columns per row.
 *
 * Only the rows had a cap: a cell in column 16384 of the XLSX made each
 * of the `FILE_IMPORT_ROW_LIMIT` rows become 16384 strings. A thousand columns go far
 * beyond what a low-code table uses as fields.
 */
export const FILE_IMPORT_COLUMN_LIMIT = 1_000

/** How many raw rows the preview and the header selector receive. */
export const RAW_ROWS_LIMIT = 50

export type SpreadsheetReadInput = {
  readonly buffer: Buffer
  readonly extension: TTableImportExtension
  /** Sheet to read. Ignored in CSV; absent reads the first. */
  readonly sheetId?: string | null
  /** Forces the delimiter instead of detecting it. Ignored in XLSX. */
  readonly delimiter?: string | null
  /** Cap of rows to materialize. Absent reads everything up to `FILE_IMPORT_ROW_LIMIT`. */
  readonly limit?: number
}

export type SpreadsheetReadResult = {
  /** Raw rows, without interpreting the header. */
  rows: string[][]
  sheets: TableImportSheet[]
  delimiter: string | null
  encoding: string
  /**
   * Rows read up to the cap (`FILE_IMPORT_ROW_LIMIT`), including those
   * `limit` did not materialize. The read stops at the cap (F4b-08).
   */
  totalRows: number
  /** The file had more rows than the cap; the later ones were not read. */
  truncated: boolean
}

/**
 * Reads CSV and XLSX into a matrix of strings.
 *
 * It does not interpret the header and does not infer types: it returns the file as it is, and
 * what decides which row is the header is step 2 of the wizard.
 */
/**
 * Ceiling on what an `.xlsx` inflates to. The upload cap (25 MB) is on the
 * compressed file; a deflate payload of that size expands to about 25 GB,
 * and ExcelJS caches every shared string in memory. A legitimate 25 MB
 * workbook inflates well below this.
 */
export const XLSX_MAX_INFLATED_BYTES = 400 * 1024 * 1024

/** Rows used to choose the delimiter. */
const DELIMITER_SAMPLE_LINES = 20

/** Bytes from the start of the CSV used to choose the delimiter. */
const DELIMITER_SAMPLE_BYTES = 64 * 1024

/** Size of the slice in which the latin1 CSV is decoded. */
const DECODE_CHUNK_BYTES = 64 * 1024

const BOM = '﻿'

/** The BOM as UTF-8 bytes (`EF BB BF`). */
const UTF8_BOM = Buffer.from(BOM, 'utf-8')

/**
 * What `jszip`'s `nodeStream()` really is: a `readable-stream` v2, with no
 * async iterator and no `destroy` (see `ArchiveReaderService`).
 */
type InflateStream = {
  on(event: 'data', handler: (chunk: string | Buffer) => void): unknown
  on(event: 'end', handler: () => void): unknown
  on(event: 'error', handler: (error: Error) => void): unknown
  pause(): unknown
}

@Service()
export default class SpreadsheetReaderService {
  async read(input: SpreadsheetReadInput): Promise<SpreadsheetReadResult> {
    if (input.extension === TABLE_IMPORT_EXTENSION.CSV) {
      return this.readCsv(input)
    }
    // A file stored before the upload checked it (analyze, preview, the
    // worker) fails here instead of taking the process down.
    if (await this.xlsxInflatesTooMuch(input.buffer)) {
      throw new Error('XLSX inflates past the read ceiling')
    }
    return this.readXlsx(input)
  }

  /**
   * `true` when the `.xlsx` (a zip) inflates past `ceiling`
   * (`XLSX_MAX_INFLATED_BYTES` unless a test passes a smaller one),
   * counted on the bytes actually inflated, never on the sizes the zip
   * declares. The reading stops at the ceiling. A buffer that is not a zip
   * answers `false`: refusing it is the reader's job.
   */
  async xlsxInflatesTooMuch(
    buffer: Buffer,
    ceiling: number = XLSX_MAX_INFLATED_BYTES,
  ): Promise<boolean> {
    let zip: JSZip
    try {
      zip = await JSZip.loadAsync(buffer)
    } catch {
      return false
    }

    let remaining = ceiling
    for (const file of Object.values(zip.files)) {
      if (file.dir) continue
      const inflated = await this.inflatedUpTo(file.nodeStream(), remaining)
      if (inflated > remaining) return true
      remaining -= inflated
    }
    return false
  }

  /**
   * Bytes the entry inflates to, counted as they come and stopped one past
   * `ceiling`: nothing is kept, so a bomb costs at most the ceiling in work.
   */
  private inflatedUpTo(
    stream: InflateStream,
    ceiling: number,
  ): Promise<number> {
    return new Promise<number>((resolve, reject) => {
      let total = 0
      let settled = false
      stream.on('data', (chunk: string | Buffer) => {
        if (settled) return
        total += Buffer.byteLength(chunk)
        if (total <= ceiling) return
        settled = true
        stream.pause()
        resolve(total)
      })
      stream.on('end', () => {
        if (settled) return
        settled = true
        resolve(total)
      })
      stream.on('error', (error: Error) => {
        if (settled) return
        settled = true
        reject(error)
      })
    })
  }

  /**
   * The delimiter that gives the most consistent column count in the first
   * rows. `null` when no candidate produces more than one column.
   */
  detectDelimiter(sample: string): string | null {
    const lines = sample
      .split(/\r?\n/)
      .slice(0, DELIMITER_SAMPLE_LINES)
      .filter((line) => line.trim().length > 0)

    if (lines.length === 0) return null

    let best: string | null = null
    let bestScore = -1

    for (const candidate of CSV_DELIMITERS) {
      const counts = lines.map((line) => this.splitLine(line, candidate).length)
      const columns = counts[0] ?? 0

      // A single column means the separator does not appear: it is not a candidate.
      if (columns < 2) continue

      // Consistency first, width as tie-breaker. A file with a comma
      // inside a quoted field still counts right because `splitLine` respects
      // the quotes.
      const consistent = counts.filter((count) => count === columns).length
      const score = consistent * 1000 + columns

      if (score > bestScore) {
        bestScore = score
        best = candidate
      }
    }

    return best
  }

  /**
   * Column names from the header row: trim, BOM removed, empty
   * becomes `Coluna N` and a duplicate gets a `(2)`, `(3)`... suffix.
   */
  resolveColumnNames(header: string[]): string[] {
    const used = new Map<string, number>()
    const names: string[] = []

    for (let index = 0; index < header.length; index++) {
      const raw = (header[index] ?? '').replace(BOM, '').trim()

      let name = raw
      if (!name) name = 'Coluna '.concat(String(index + 1))

      const seen = used.get(name.toLowerCase()) ?? 0
      used.set(name.toLowerCase(), seen + 1)

      // The first occurrence stays intact; the following ones get a suffix, which is
      // what keeps the name readable instead of renaming both.
      if (seen > 0)
        name = name
          .concat(' (')
          .concat(String(seen + 1))
          .concat(')')

      names.push(name)
    }

    return names
  }

  /**
   * Splits a row respecting double quotes, including the escaped quote `""`.
   *
   * It exists only for delimiter **detection**, which needs to count columns
   * before there is a configured parser. The real reading belongs to
   * `csv-parser`.
   */
  private splitLine(line: string, delimiter: string): string[] {
    const parts: string[] = []
    let current = ''
    let quoted = false

    for (let index = 0; index < line.length; index++) {
      const char = line[index]

      if (char === '"') {
        if (quoted && line[index + 1] === '"') {
          current = current.concat('"')
          index++
          continue
        }
        quoted = !quoted
        continue
      }

      if (char === delimiter && !quoted) {
        parts.push(current)
        current = ''
        continue
      }

      current = current.concat(char ?? '')
    }

    parts.push(current)
    return parts
  }

  /**
   * The CSV as `csv-parser` reads it, without copying it whole.
   *
   * There is no encoding detection lib in the project, and adding one because
   * of this would be a new dependency for a guess. A file that is not valid UTF-8
   * (`isUtf8`, without decoding) is latin1 (cp1252), which is what remains in the world
   * of spreadsheets exported from Excel in pt-BR.
   *
   * The parser works in bytes and returns the cell as UTF-8: the UTF-8 file
   * goes as is (the BOM leaves through `subarray`, which does not copy), and latin1 goes in
   * decoded slices. Before, the buffer became a whole string, plus one copy
   * to remove the BOM, and the parser converted it back into a `Buffer`.
   */
  private csvSource(buffer: Buffer): {
    chunks: Iterable<Buffer | string>
    sample: string
    encoding: string
  } {
    if (isUtf8(buffer)) {
      let body = buffer
      if (body.subarray(0, UTF8_BOM.length).equals(UTF8_BOM))
        body = body.subarray(UTF8_BOM.length)
      return {
        chunks: [body],
        sample: this.sampleOf(body, 'utf-8'),
        encoding: 'utf-8',
      }
    }
    return {
      chunks: this.latin1Chunks(buffer),
      sample: this.sampleOf(buffer, 'latin1'),
      encoding: 'latin1',
    }
  }

  /** latin1 is one byte per character: slicing at any point is safe. */
  private *latin1Chunks(buffer: Buffer): Generator<string> {
    for (let start = 0; start < buffer.length; start += DECODE_CHUNK_BYTES)
      yield buffer
        .subarray(start, start + DECODE_CHUNK_BYTES)
        .toString('latin1')
  }

  /**
   * The start of the file, for delimiter detection (which looks at the
   * first rows). Cut in the middle, the last incomplete row leaves.
   */
  private sampleOf(buffer: Buffer, encoding: 'utf-8' | 'latin1'): string {
    const sample = buffer.subarray(0, DELIMITER_SAMPLE_BYTES).toString(encoding)
    if (buffer.length <= DELIMITER_SAMPLE_BYTES) return sample
    const lastBreak = sample.lastIndexOf('\n')
    if (lastBreak === -1) return sample
    return sample.slice(0, lastBreak)
  }

  private async readCsv(
    input: SpreadsheetReadInput,
  ): Promise<SpreadsheetReadResult> {
    const { chunks, sample, encoding } = this.csvSource(input.buffer)

    let delimiter = input.delimiter ?? null
    if (!delimiter) delimiter = this.detectDelimiter(sample)

    if (!delimiter) {
      return {
        rows: [],
        sheets: [],
        delimiter: null,
        encoding,
        totalRows: 0,
        truncated: false,
      }
    }

    const limit = input.limit ?? FILE_IMPORT_ROW_LIMIT
    const rows: string[][] = []
    let totalRows = 0
    let truncated = false

    await new Promise<void>((resolve, reject) => {
      const source = Readable.from(chunks)
      // `headers: false` is what makes the parser return the row by index instead
      // of matching it with a header: here nobody knows yet which row is
      // the header, and that decision belongs to step 2.
      const parser = source.pipe(csv({ separator: delimiter, headers: false }))
      parser
        .on('data', (row: Record<string, string>) => {
          if (truncated) return
          // The row beyond the cap only proves the file goes on: the read
          // stops here, instead of sweeping the rest only to count (F4b-08).
          if (totalRows >= FILE_IMPORT_ROW_LIMIT) {
            truncated = true
            source.destroy()
            parser.destroy()
            resolve()
            return
          }
          totalRows++
          if (rows.length >= limit) return
          rows.push(
            Object.values(row)
              .slice(0, FILE_IMPORT_COLUMN_LIMIT)
              .map((cell) => cell ?? ''),
          )
        })
        .on('end', () => resolve())
        .on('error', (error: Error) => reject(error))
    })

    return { rows, sheets: [], delimiter, encoding, totalRows, truncated }
  }

  private async readXlsx(
    input: SpreadsheetReadInput,
  ): Promise<SpreadsheetReadResult> {
    const limit = input.limit ?? FILE_IMPORT_ROW_LIMIT
    const sheets: TableImportSheet[] = []
    const rows: string[][] = []
    let totalRows = 0
    let truncated = false

    const reader = new ExcelJS.stream.xlsx.WorkbookReader(
      Readable.from(input.buffer),
      // `styles: 'cache'` is not decoration: the exceljs default is `'ignore'`, and
      // without the styles a date cell comes back as the Excel **serial**
      // (`43832.127...`) instead of `Date` -- and the type inference would
      // see the whole column as a number.
      {
        worksheets: 'emit',
        sharedStrings: 'cache',
        styles: 'cache',
        entries: 'emit',
      },
    )

    for await (const worksheet of reader) {
      const sheet = this.identify(worksheet, sheets.length + 1)
      const id = sheet.id
      sheets.push(sheet)

      // All sheets go into `sheets` for the step 2 selector, but only the
      // chosen one is materialized. Without `sheetId`, the first.
      const wanted = input.sheetId ?? null
      const isTarget = (!wanted && sheets.length === 1) || wanted === id
      if (!isTarget) continue

      for await (const row of worksheet) {
        // Stops at the cap, like the CSV (F4b-08).
        if (totalRows >= FILE_IMPORT_ROW_LIMIT) {
          truncated = true
          break
        }
        totalRows++
        if (rows.length >= limit) continue
        rows.push(this.rowToStrings(row))
      }
    }

    return {
      rows,
      sheets,
      delimiter: null,
      encoding: 'utf-8',
      totalRows,
      truncated,
    }
  }

  /**
   * Sheet id and name.
   *
   * `WorksheetReader` exposes both at runtime, but the exceljs 4.4 `index.d.ts`
   * does not declare them. An explicit narrow over `unknown` instead of `as`, which
   * rule 3 forbids -- and the cast here would lie about a type the lib actually
   * does not promise.
   */
  private identify(worksheet: unknown, position: number): TableImportSheet {
    let id = String(position)
    let name = ''

    if (typeof worksheet === 'object' && worksheet !== null) {
      // `Reflect.get`, not spread: spreading the `WorksheetReader` would copy the
      // whole workbook graph (input stream included) just to read two
      // fields.
      const rawId: unknown = Reflect.get(worksheet, 'id')
      if (typeof rawId === 'number' || typeof rawId === 'string') {
        id = String(rawId)
      }
      const rawName: unknown = Reflect.get(worksheet, 'name')
      if (typeof rawName === 'string') name = rawName
    }

    if (!name) name = 'Planilha '.concat(id)

    return { id, name }
  }

  /**
   * The exceljs row to strings.
   *
   * `row.values` is a **sparse array with an empty index 0** (Excel column 1
   * is index 1), and a skipped cell vanishes from the array instead of becoming empty.
   * That is why the read is by `getCell(n)` up to `cellCount`, and not by `values`.
   */
  private rowToStrings(row: ExcelJS.Row): string[] {
    const cells: string[] = []
    const last = Math.min(row.cellCount, FILE_IMPORT_COLUMN_LIMIT)
    for (let index = 1; index <= last; index++) {
      cells.push(this.cellToString(row.getCell(index).value))
    }
    return cells
  }

  private cellToString(value: ExcelJS.CellValue): string {
    if (value === null || value === undefined) return ''
    if (value instanceof Date) return value.toISOString()
    if (typeof value === 'string') return value.trim()
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value)
    }

    if (typeof value === 'object') {
      // Formula: what matters is the result, not the expression.
      if ('result' in value) return this.cellToString(value.result ?? null)
      if ('text' in value && typeof value.text === 'string') {
        return value.text.trim()
      }
      // Rich text: the cell is the concatenation of the fragments.
      if ('richText' in value && Array.isArray(value.richText)) {
        return value.richText
          .map((fragment) => fragment.text)
          .join('')
          .trim()
      }
      if ('error' in value) return ''
    }

    // A cell of another shape (hyperlink without text, for example): no text,
    // instead of `[object Object]`.
    return ''
  }
}
