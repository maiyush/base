import { JOB_STATUS } from './common.js'
import type { Base, JobCounters, ValueOf } from './common.js'
import { type FIELD_FORMAT } from '../enums/field-format.js'
import { type FIELD_TYPE } from '../enums/field-type.js'
import { type TABLE_STYLE } from '../enums/table.js'
import type { Merge } from '../merge.js'

/**
 * Accepted formats. Legacy `.xls` (BIFF) is **left out**: it is another file
 * format, only SheetJS reads it, and its npm version is stuck with CVEs.
 */
export const TABLE_IMPORT_EXTENSION = {
  CSV: 'csv',
  XLSX: 'xlsx',
} as const

/**
 * `PENDING`: file uploaded and analyzed; no commit yet. `PARTIAL`:
 * table created, but at least one row failed.
 */
export const TABLE_IMPORT_STATUS = JOB_STATUS

export const TABLE_IMPORT_STEP = {
  CREATING_TABLE: 'CREATING_TABLE',
  CREATING_RELATED_TABLES: 'CREATING_RELATED_TABLES',
  IMPORTING_RECORDS: 'IMPORTING_RECORDS',
} as const

/** Where the target table of a relationship column comes from. */
export const TABLE_IMPORT_RELATION_MODE = {
  LINK_EXISTING: 'LINK_EXISTING',
  CREATE_NEW: 'CREATE_NEW',
} as const

/** What to do with a value that matches no record in the target table. */
export const TABLE_IMPORT_ON_MISSING = {
  CREATE: 'CREATE',
  LEAVE_EMPTY: 'LEAVE_EMPTY',
} as const

export type TTableImportExtension = ValueOf<typeof TABLE_IMPORT_EXTENSION>
export type TTableImportStatus = ValueOf<typeof TABLE_IMPORT_STATUS>
export type TTableImportStep = ValueOf<typeof TABLE_IMPORT_STEP>
export type TTableImportRelationMode = ValueOf<
  typeof TABLE_IMPORT_RELATION_MODE
>
export type TTableImportOnMissing = ValueOf<typeof TABLE_IMPORT_ON_MISSING>

/**
 * A DROPDOWN option built from the column.
 *
 * `values` is plural because the user can **merge**: "SP" and "Sao Paulo" become
 * a single option, and both spellings must keep resolving to it
 * when mapping the cell.
 */
export type TableImportOption = {
  label: string
  values: string[]
}

export type TableImportRelationConfig = {
  mode: TTableImportRelationMode
  /** `LINK_EXISTING`: id of the already existing table. */
  targetTableId: string | null
  /** `CREATE_NEW`: name of the table to create. */
  targetTableName: string | null
  /** `LINK_EXISTING`: the target's field against which to match the cell value. */
  matchFieldId: string | null
  onMissing: TTableImportOnMissing
}

/**
 * A column's mapping, as the user left it in step 3. It is this that travels
 * in the job payload — the worker reinfers nothing.
 */
export type TableImportColumnConfig = {
  /** Position of the column in the file, 0-based. Does not change with renaming. */
  index: number
  /** Name of the field at the destination. Starts from the header and is editable. */
  name: string
  type: ValueOf<typeof FIELD_TYPE>
  format: ValueOf<typeof FIELD_FORMAT> | null
  included: boolean
  /** `DROPDOWN`: false = Selecao, true = Tags. */
  multiple: boolean
  /** Group values ignoring case and spaces before they become an option. */
  normalizeCase: boolean
  /** The cell's inner separator (Tags and multiple relationship). */
  delimiter: string | null
  options: TableImportOption[]
  relation: TableImportRelationConfig | null
}

/** A column as the analyzer saw it. Not persisted: it is a route response. */
export type TableImportColumnAnalysis = {
  index: number
  name: string
  suggestedType: ValueOf<typeof FIELD_TYPE>
  suggestedFormat: ValueOf<typeof FIELD_FORMAT> | null
  suggestedMultiple: boolean
  sample: string[]
  distinctCount: number
  emptyCount: number
  detectedDelimiter: string | null
  /** Sorted by frequency. Empty when the cardinality is too high. */
  distinctValues: Array<{ value: string; count: number }>
}

export type TableImportFile = {
  name: string
  size: number
  extension: TTableImportExtension
}

/** A spreadsheet tab. In CSV the list is empty. */
export type TableImportSheet = {
  id: string
  name: string
}

/**
 * A row that failed. The field in the document is called `failures`, not `errors`:
 * the name stayed from the Mongoose era, when `errors` was a reserved pathname,
 * and renaming the written field is not worth the migration.
 */
export type TableImportFailure = {
  /** Row number in the file, 1-based, counting the header. */
  row: number
  column: string | null
  value: string | null
  reason: string
}

export type TableImportCounters = JobCounters

export type TableImport = Merge<
  Base,
  {
    file: TableImportFile
    /** Storage document with the raw file. Deleted on cleanup. */
    storage: string | null
    sheets: TableImportSheet[]
    selectedSheetId: string | null
    delimiter: string | null
    encoding: string
    /** The header row, 0-based over the raw rows. */
    headerRowIndex: number
    /** Data rows, already discounting the header and what comes before it. */
    totalRows: number
    owner: string
    status: TTableImportStatus
    step: TTableImportStep | null
    jobId: string | null
    /** Filled on commit. It is also what makes the commit idempotent. */
    table: string | null
    listName: string | null
    /** Display mode chosen in step 4. */
    style: ValueOf<typeof TABLE_STYLE> | null
    /** The step 3 mapping, as the user left it. Empty until the commit. */
    columns: TableImportColumnConfig[]
    counters: TableImportCounters
    failures: TableImportFailure[]
    committedAt: Date | null
  }
>

/**
 * The separator **on the wire**, as a token.
 *
 * It does not carry the raw character, and the reason is concrete: Zod's
 * `convertEmptyStringsToNull` decides "empty" with trim, and runs
 * **before** any rule. `"\t"` and `"\n"` arrive as `null` in the
 * use-case, with no error at all -- so choosing "Quebra de linha" as the tags
 * separator produced a column without a separator, and the cell `"a\nb"` became a single
 * tag. A token is immune to that, and also says what it is when reading the payload.
 *
 * The storage and the worker keep the character: the translation happens at the
 * edge, in `ImportDelimiters.char` (input) and `ImportDelimiters.token` (output).
 */
export const TABLE_IMPORT_DELIMITER = {
  COMMA: 'COMMA',
  SEMICOLON: 'SEMICOLON',
  PIPE: 'PIPE',
  TAB: 'TAB',
  NEWLINE: 'NEWLINE',
} as const

export type TTableImportDelimiter = ValueOf<typeof TABLE_IMPORT_DELIMITER>

const CHAR_BY_TOKEN = {
  COMMA: ',',
  SEMICOLON: ';',
  PIPE: '|',
  TAB: '\t',
  NEWLINE: '\n',
} as const satisfies Record<TTableImportDelimiter, string>

/** The import's list separator: API token <-> character. */
export class ImportDelimiters {
  /** Token -> character. `null` for a missing or unknown token. */
  static char(token: string | null | undefined): string | null {
    if (!token) return null
    if (!ImportDelimiters.isToken(token)) return null
    return CHAR_BY_TOKEN[token]
  }

  /** Character -> token, for the response. `null` when there is no separator. */
  static token(char: string | null | undefined): TTableImportDelimiter | null {
    if (!char) return null

    for (const [token, candidate] of Object.entries(CHAR_BY_TOKEN)) {
      if (candidate === char && ImportDelimiters.isToken(token)) return token
    }

    return null
  }

  private static isToken(value: string): value is TTableImportDelimiter {
    return Object.hasOwn(CHAR_BY_TOKEN, value)
  }
}
