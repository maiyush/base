import type { ImportJob } from '#extensions/core/tools/installation-import/ir.types'

/** What the worker writes on the job as it runs. */
export type ImportJobPatch = Partial<
  Pick<
    ImportJob,
    | 'status'
    | 'phase'
    | 'currentTable'
    | 'processed'
    | 'total'
    | 'imported'
    | 'tablesCreated'
    | 'fieldsCreated'
    | 'failures'
    | 'errorCount'
    | 'startedAt'
    | 'finishedAt'
  >
>

/**
 * The import jobs of the current workspace (`domain.md` §5). A job is its
 * user's: another user's id answers `null` like a missing one.
 */
export abstract class ImportJobRepository {
  /** A queued job of the plan, for the user. */
  abstract createQueued(data: {
    planId: string
    userId: string
  }): Promise<ImportJob>

  abstract findOwned(id: string, userId: string): Promise<ImportJob | null>

  /** Writes the progress of the job (the worker, outside any request). */
  abstract patch(id: string, patch: ImportJobPatch): Promise<void>
}
