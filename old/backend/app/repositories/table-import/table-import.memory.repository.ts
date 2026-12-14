import { TABLE_IMPORT_STATUS } from '@lowcodejs/shared'
import type {
  TableImport as TableImportRecord,
  TableImportCounters,
  TTableImportStep,
} from '@lowcodejs/shared'

import type { TableImportRun } from '#domain/table-import/table-import.entity'
import { TableImport } from '#domain/table-import/table-import.entity'

import type { TableImportOwnerScope } from './table-import.repository'
import { TableImportRepository } from './table-import.repository'

/**
 * `TableImportRepository` over a `Map`, for the unit specs (`domain.md`
 * §5.3). It keeps the stored shape, so the views come straight from it; every
 * write and read goes through `structuredClone`.
 */
export class TableImportMemoryRepository extends TableImportRepository {
  private readonly rows = new Map<string, TableImportRecord>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async create(tableImport: TableImport): Promise<void> {
    const state = structuredClone(tableImport.snapshot())
    const at = this.tick()
    this.rows.set(tableImport.id, {
      _id: state.id,
      file: state.file,
      storage: state.storage,
      sheets: state.sheets,
      selectedSheetId: state.selectedSheetId,
      delimiter: state.delimiter,
      encoding: state.encoding,
      headerRowIndex: state.headerRowIndex,
      totalRows: state.totalRows,
      owner: state.owner,
      status: state.status,
      step: state.step,
      jobId: state.jobId,
      table: state.table,
      listName: state.listName,
      style: state.style,
      columns: state.columns,
      counters: state.counters,
      failures: state.failures,
      committedAt: state.committedAt,
      createdAt: at,
      updatedAt: at,
      trashed: false,
      trashedAt: null,
    })
  }

  async findOwned(scope: TableImportOwnerScope): Promise<TableImport | null> {
    const found = await this.detailOwned(scope)
    if (!found) return null
    return TableImport.restore({
      id: found._id,
      owner: found.owner,
      file: found.file,
      storage: found.storage,
      sheets: found.sheets,
      selectedSheetId: found.selectedSheetId,
      delimiter: found.delimiter,
      encoding: found.encoding,
      headerRowIndex: found.headerRowIndex,
      totalRows: found.totalRows,
      status: found.status,
      step: found.step,
      jobId: found.jobId,
      table: found.table,
      listName: found.listName,
      style: found.style,
      columns: found.columns,
      counters: found.counters,
      failures: found.failures,
      committedAt: found.committedAt,
    })
  }

  async detailOwned(
    scope: TableImportOwnerScope,
  ): Promise<TableImportRecord | null> {
    const found = await this.findActiveView(scope.id)
    if (!found || found.owner !== scope.owner) return null
    return found
  }

  async findActiveView(id: string): Promise<TableImportRecord | null> {
    const row = this.rows.get(id)
    if (!row || row.trashed) return null
    return structuredClone(row)
  }

  async detail(id: string): Promise<TableImportRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return structuredClone(row)
  }

  async saveReading(tableImport: TableImport): Promise<void> {
    const state = structuredClone(tableImport.snapshot())
    this.update(tableImport.id, (row) => {
      row.selectedSheetId = state.selectedSheetId
      row.delimiter = state.delimiter
      row.encoding = state.encoding
      row.headerRowIndex = state.headerRowIndex
      row.totalRows = state.totalRows
    })
  }

  async claimPlan(tableImport: TableImport): Promise<boolean> {
    const row = this.rows.get(tableImport.id)
    if (!row || row.jobId !== null) return false
    const state = structuredClone(tableImport.snapshot())
    this.update(tableImport.id, (target) => {
      target.listName = state.listName
      target.style = state.style
      target.selectedSheetId = state.selectedSheetId
      target.headerRowIndex = state.headerRowIndex
      target.columns = state.columns
      target.status = state.status
      target.counters = state.counters
      target.failures = state.failures
      target.jobId = state.jobId
    })
    return true
  }

  async releaseJob(id: string): Promise<void> {
    this.update(id, (row) => {
      row.jobId = null
    })
  }

  async recordProgress(
    id: string,
    step: TTableImportStep,
    counters: TableImportCounters,
  ): Promise<void> {
    const row = this.rows.get(id)
    if (!row || !TableImport.PROGRESS_STATUSES.includes(row.status)) return
    this.update(id, (target) => {
      target.status = TABLE_IMPORT_STATUS.RUNNING
      target.step = step
      target.counters = structuredClone(counters)
    })
  }

  async recordOutcome(id: string, run: TableImportRun): Promise<void> {
    const outcome = structuredClone(TableImport.outcomeOf(run))
    this.update(id, (row) => {
      row.status = outcome.status
      row.step = outcome.step
      row.table = outcome.table
      row.failures = outcome.failures
      row.counters = outcome.counters
      row.committedAt = outcome.committedAt
    })
  }

  async markFailed(id: string): Promise<void> {
    this.update(id, (row) => {
      row.status = TABLE_IMPORT_STATUS.FAILED
      row.step = null
    })
  }

  async releaseFile(id: string): Promise<void> {
    this.update(id, (row) => {
      row.storage = null
    })
  }

  async listStale(before: Date, limit: number): Promise<TableImportRecord[]> {
    return [...this.rows.values()]
      .filter((row) => row.createdAt < before)
      .slice(0, limit)
      .map((row) => structuredClone(row))
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  /** A write: the change lands and `updatedAt` moves, as on the driver. */
  private update(id: string, change: (row: TableImportRecord) => void): void {
    const row = this.rows.get(id)
    if (!row) return
    change(row)
    row.updatedAt = this.tick()
  }

  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }
}
