import type {
  TableImport as TableImportRecord,
  TableImportCounters,
  TTableImportStep,
} from '@lowcodejs/shared'

import type {
  TableImport,
  TableImportRun,
} from '#domain/table-import/table-import.entity'

/**
 * Whose session it is. The owner goes into the lookup (`domain.md` §5.1):
 * another user's session answers `null` like a missing one.
 */
export type TableImportOwnerScope = {
  readonly id: string
  readonly owner: string
}

/**
 * The spreadsheet import sessions of the current workspace (`domain.md` §5).
 * The routes write through the `TableImport` entity; the queue worker, which
 * runs outside the request, writes progress and outcome by intent. Reads that
 * answer a route or feed the runner return the stored shape (`TableImportRecord`).
 */
export abstract class TableImportRepository {
  /** A fresh id for `TableImport.create`. */
  abstract nextId(): string

  abstract create(tableImport: TableImport): Promise<void>

  /** The live session, only if it is the owner's. */
  abstract findOwned(scope: TableImportOwnerScope): Promise<TableImport | null>

  /** `findOwned`, as the status, report and preview routes read it. */
  abstract detailOwned(
    scope: TableImportOwnerScope,
  ): Promise<TableImportRecord | null>

  /** The live session as the runner reads it. */
  abstract findActiveView(id: string): Promise<TableImportRecord | null>

  /** The session, trash included. */
  abstract detail(id: string): Promise<TableImportRecord | null>

  /** Writes how the analysis reads the file, and nothing else. */
  abstract saveReading(tableImport: TableImport): Promise<void>

  /**
   * Writes the plan and its job only while the session has no job, in one
   * operation, and answers whether this call did it. Of two concurrent
   * commits (the double click on "Importar"), only one enqueues.
   */
  abstract claimPlan(tableImport: TableImport): Promise<boolean>

  /** Gives the claim back: the job never reached the queue. */
  abstract releaseJob(id: string): Promise<void>

  /**
   * Progress of the run: the session turns RUNNING at this step with these
   * counters, only while it is in `TableImport.PROGRESS_STATUSES`.
   */
  abstract recordProgress(
    id: string,
    step: TTableImportStep,
    counters: TableImportCounters,
  ): Promise<void>

  /** The end of the run, as `TableImport.outcomeOf` records it. */
  abstract recordOutcome(id: string, run: TableImportRun): Promise<void>

  abstract markFailed(id: string): Promise<void>

  /** Forgets the raw file after it was discarded. */
  abstract releaseFile(id: string): Promise<void>

  /** Up to `limit` sessions created before `before`, whatever their status. */
  abstract listStale(before: Date, limit: number): Promise<TableImportRecord[]>

  /** Deletes for good. */
  abstract delete(id: string): Promise<void>
}
