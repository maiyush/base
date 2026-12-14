import { type TABLE_STYLE, TABLE_IMPORT_STATUS } from '@lowcodejs/shared'
import type {
  TableImportCounters,
  TableImportFailure,
  TableImportFile,
  TableImportSheet,
  TableImportColumnConfig,
  TTableImportStatus,
  TTableImportStep,
  ValueOf,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  TableImportNoFieldsError,
  TableImportPlanError,
} from './table-import.errors'

export type TableImportStyle = ValueOf<typeof TABLE_STYLE>

export type TableImportProps = {
  readonly id: string
  /** From the JWT, never from the request body. */
  readonly owner: string
  readonly file: TableImportFile
  /** The raw file as a Storage document; dropped once the import ends. */
  readonly storage: string | null
  readonly sheets: TableImportSheet[]
  selectedSheetId: string | null
  delimiter: string | null
  encoding: string
  /** Header row, 0-based over the raw rows. */
  headerRowIndex: number
  /** Data rows (the raw total until the header is chosen). */
  totalRows: number
  status: TTableImportStatus
  readonly step: TTableImportStep | null
  /** Set on commit; it is what makes the commit idempotent. */
  jobId: string | null
  readonly table: string | null
  listName: string | null
  style: TableImportStyle | null
  columns: TableImportColumnConfig[]
  counters: TableImportCounters
  failures: TableImportFailure[]
  readonly committedAt: Date | null
}

/** What a session is born with: the uploaded file as the reader saw it. */
export type TableImportCreateInput = {
  readonly id: string
  readonly owner: string
  readonly file: TableImportFile
  readonly storage: string
  readonly sheets: TableImportSheet[]
  readonly delimiter: string | null
  readonly encoding: string
  /** The raw total of the file: the header is not chosen yet. */
  readonly totalRows: number
}

/** How the analysis (step 2) read the file: sheet, header and data rows. */
export type TableImportReading = {
  readonly selectedSheetId: string | null
  readonly delimiter: string | null
  readonly encoding: string
  readonly headerRowIndex: number
  readonly totalRows: number
}

/** The plan the commit hands to the queue, with the job that runs it. */
export type TableImportPlan = {
  readonly listName: string
  readonly style: TableImportStyle
  /** `null` keeps the sheet the analysis chose. */
  readonly selectedSheetId: string | null
  readonly headerRowIndex: number
  /** The column mapping, with the delimiter as the character. */
  readonly columns: TableImportColumnConfig[]
  readonly jobId: string
}

/** What the worker's run produced. */
export type TableImportRun = {
  readonly table: string
  readonly failures: TableImportFailure[]
  readonly total: number
  readonly failed: number
  readonly committedAt: Date
}

/** The fields the end of a run writes. */
export type TableImportOutcome = {
  readonly status: TTableImportStatus
  readonly step: null
  readonly table: string
  readonly failures: TableImportFailure[]
  readonly counters: TableImportCounters
  readonly committedAt: Date
}

/**
 * A spreadsheet import session: the upload opens it, the analysis records how
 * the file is read, the commit plans it and hands it to the queue, and the
 * worker writes progress and outcome. Persistence is the
 * `TableImportRepository`; the job carries the plan of the request in its
 * payload (`docs/RULES.md` §3).
 */
export class TableImport {
  /**
   * The statuses in which the session still takes progress. A late progress
   * write must never take a finished import back to RUNNING: the screen
   * would wait for a bar that never completes.
   */
  static readonly PROGRESS_STATUSES: ReadonlyArray<TTableImportStatus> = [
    TABLE_IMPORT_STATUS.PENDING,
    TABLE_IMPORT_STATUS.RUNNING,
  ]

  private constructor(private readonly props: TableImportProps) {}

  /** Born PENDING, without a plan or a job, on the first sheet. */
  static create(input: TableImportCreateInput): TableImport {
    return new TableImport({
      id: input.id,
      owner: input.owner,
      file: input.file,
      storage: input.storage,
      sheets: input.sheets,
      selectedSheetId: input.sheets[0]?.id ?? null,
      delimiter: input.delimiter,
      encoding: input.encoding,
      headerRowIndex: 0,
      totalRows: input.totalRows,
      status: TABLE_IMPORT_STATUS.PENDING,
      step: null,
      jobId: null,
      table: null,
      listName: null,
      style: null,
      columns: [],
      counters: { processed: 0, total: 0, errors: 0 },
      failures: [],
      committedAt: null,
    })
  }

  /** Rehydration by the repository. */
  static restore(props: TableImportProps): TableImport {
    return new TableImport({ ...props })
  }

  /** An import with no column to create a field from has nothing to do. */
  static requireIncluded(
    columns: ReadonlyArray<TableImportColumnConfig>,
  ): Either<TableImportNoFieldsError, TableImportColumnConfig[]> {
    const included = columns.filter((column) => column.included)
    if (included.length === 0) return left({ code: 'FILE_IMPORT_NO_FIELDS' })
    return right(included)
  }

  /** How a finished run is recorded: PARTIAL when any row failed. */
  static outcomeOf(run: TableImportRun): TableImportOutcome {
    let status: TTableImportStatus = TABLE_IMPORT_STATUS.COMPLETED
    if (run.failed > 0) status = TABLE_IMPORT_STATUS.PARTIAL

    return {
      status,
      step: null,
      table: run.table,
      failures: run.failures,
      counters: { processed: run.total, total: run.total, errors: run.failed },
      committedAt: run.committedAt,
    }
  }

  /** The analysis chose a sheet and a header: the session reads the file so. */
  recordReading(reading: TableImportReading): void {
    this.props.selectedSheetId = reading.selectedSheetId
    this.props.delimiter = reading.delimiter
    this.props.encoding = reading.encoding
    this.props.headerRowIndex = reading.headerRowIndex
    this.props.totalRows = reading.totalRows
  }

  /**
   * The commit's plan: at least one included column, and no two included
   * columns with the same name (case and spaces aside). The session starts
   * over as PENDING, with nothing processed out of its data rows.
   */
  plan(plan: TableImportPlan): Either<TableImportPlanError, TableImport> {
    const included = TableImport.requireIncluded(plan.columns)
    if (included.isLeft()) return left(included.value)

    const duplicated = this.firstDuplicatedName(included.value)
    if (duplicated !== null)
      return left({ code: 'FILE_IMPORT_DUPLICATED_FIELD', name: duplicated })

    this.props.listName = plan.listName
    this.props.style = plan.style
    if (plan.selectedSheetId !== null)
      this.props.selectedSheetId = plan.selectedSheetId
    this.props.headerRowIndex = plan.headerRowIndex
    this.props.columns = plan.columns
    this.props.status = TABLE_IMPORT_STATUS.PENDING
    this.props.counters = {
      processed: 0,
      total: this.props.totalRows,
      errors: 0,
    }
    this.props.failures = []
    this.props.jobId = plan.jobId
    return right(this)
  }

  /** The first repeated name among the included columns, or `null`. */
  private firstDuplicatedName(
    columns: ReadonlyArray<TableImportColumnConfig>,
  ): string | null {
    const seen = new Set<string>()

    for (const column of columns) {
      const key = column.name.trim().toLocaleLowerCase('pt-BR')
      if (seen.has(key)) return column.name
      seen.add(key)
    }

    return null
  }

  get id(): string {
    return this.props.id
  }

  /** The queued job, when a commit already handed the session over. */
  get jobId(): string | null {
    return this.props.jobId
  }

  snapshot(): Readonly<TableImportProps> {
    return { ...this.props }
  }
}
