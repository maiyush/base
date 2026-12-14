import type {
  RowFileBatch as RowFileBatchRecord,
  RowFileBatchCounters,
  RowFileBatchFailure,
  TRowFileBatchStatus,
} from '@lowcodejs/shared'

import type { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'

/**
 * Whose batch it is. The owner and the table go into the lookup (`domain.md`
 * §5.1): another user's batch, or one of another table than the URL's,
 * answers `null` like a missing one.
 */
export type RowFileBatchOwnerScope = {
  readonly id: string
  readonly owner: string
  /** The table of the URL: the `TableAccessMiddleware` checks access there. */
  readonly table: string
}

/** What the worker writes when the run ends. */
export type RowFileBatchOutcome = {
  readonly status: TRowFileBatchStatus
  readonly failures: RowFileBatchFailure[]
  readonly counters: RowFileBatchCounters
  readonly committedAt: Date
}

/** The Storage document an entry of the `.zip` became. */
export type RowFileBatchEntryStorage = {
  readonly index: number
  readonly storage: string
}

/**
 * The file batches of the current workspace (`domain.md` §5). The routes
 * write through the `RowFileBatch` entity; the queue worker, which runs
 * outside the request, writes progress and outcome by intent. Reads that
 * answer a route return the response shape (`RowFileBatchRecord`).
 */
export abstract class RowFileBatchRepository {
  /** A fresh id for `RowFileBatch.create`. */
  abstract nextId(): string

  /** The live batch, only if it is the owner's and of that table. */
  abstract findOwned(
    scope: RowFileBatchOwnerScope,
  ): Promise<RowFileBatch | null>

  /** `findOwned`, as the status route answers it. */
  abstract detailOwned(
    scope: RowFileBatchOwnerScope,
  ): Promise<RowFileBatchRecord | null>

  /** The batch as a route answers it, trash included. */
  abstract detail(id: string): Promise<RowFileBatchRecord | null>

  /** The live batch as the runner reads it. */
  abstract findActiveView(id: string): Promise<RowFileBatchRecord | null>

  /**
   * Inserts the batch. `false` when its (owner, `Idempotency-Key`) is already taken by
   * another batch: the unique index refused it, nothing was written.
   */
  abstract create(batch: RowFileBatch): Promise<boolean>

  /**
   * The batch the owner already opened with this `Idempotency-Key`, live or not
   * (the key stays reserved by the unique index). `null` when none.
   */
  abstract findByIdempotencyKey(
    owner: string,
    key: string,
  ): Promise<RowFileBatchRecord | null>

  /**
   * Writes the plan (entries, fields, counters) and nothing else: never the
   * job, which a concurrent commit may have claimed in between.
   */
  abstract savePlan(batch: RowFileBatch): Promise<void>

  /**
   * Sets the job only while the batch has none, and answers whether this call
   * set it. Two concurrent commits both read no job and both enqueue; the
   * condition keeps the first one's job instead of overwriting it.
   */
  abstract claimJob(id: string, jobId: string): Promise<boolean>

  /** The job a commit already set, if any. */
  abstract jobIdOf(id: string): Promise<string | null>

  /**
   * Progress of the run: the batch turns RUNNING with these counters, only
   * while it is in `RowFileBatch.PROGRESS_STATUSES`.
   */
  abstract recordProgress(
    id: string,
    counters: RowFileBatchCounters,
  ): Promise<void>

  /** The end of the run; the `.zip` is no longer held. */
  abstract recordOutcome(
    id: string,
    outcome: RowFileBatchOutcome,
  ): Promise<void>

  abstract markFailed(id: string): Promise<void>

  /** Forgets the `.zip` after it was discarded. */
  abstract releaseArchive(id: string): Promise<void>

  /** Writes back the Storage documents the `.zip` entries became. */
  abstract recordEntryStorages(
    id: string,
    storages: ReadonlyArray<RowFileBatchEntryStorage>,
  ): Promise<void>

  /**
   * Up to `limit` batches not touched since `before`, RUNNING ones left out:
   * a long run would otherwise be swept away by another job mid-run.
   */
  abstract listStale(before: Date, limit: number): Promise<RowFileBatchRecord[]>

  /** Deletes for good. */
  abstract delete(id: string): Promise<void>
}
