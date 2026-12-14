import { ROW_FILE_BATCH_STATUS } from '@lowcodejs/shared'
import type {
  RowFileBatch as RowFileBatchRecord,
  RowFileBatchCounters,
} from '@lowcodejs/shared'

import { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'

import type {
  RowFileBatchEntryStorage,
  RowFileBatchOutcome,
  RowFileBatchOwnerScope,
} from './row-file-batch.repository'
import { RowFileBatchRepository } from './row-file-batch.repository'

/**
 * `RowFileBatchRepository` over a `Map`, for the unit specs (`domain.md`
 * §5.3). It keeps the stored shape, so the views come straight from it; every
 * write and read goes through `structuredClone`.
 */
export class RowFileBatchMemoryRepository extends RowFileBatchRepository {
  private readonly rows = new Map<string, RowFileBatchRecord>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async findOwned(scope: RowFileBatchOwnerScope): Promise<RowFileBatch | null> {
    const batch = await this.detailOwned(scope)
    if (!batch) return null
    return RowFileBatch.restore({
      id: batch._id,
      table: batch.table,
      archiveStorage: batch.archiveStorage,
      entries: batch.entries,
      titleFieldId: batch.titleFieldId,
      fileFieldId: batch.fileFieldId,
      categoryFieldId: batch.categoryFieldId ?? null,
      categoryIds: batch.categoryIds ?? [],
      owner: batch.owner,
      status: batch.status,
      jobId: batch.jobId,
      idempotencyKey: batch.idempotencyKey ?? null,
      counters: batch.counters,
    })
  }

  async detailOwned(
    scope: RowFileBatchOwnerScope,
  ): Promise<RowFileBatchRecord | null> {
    const batch = await this.findActiveView(scope.id)
    if (!batch) return null
    if (batch.owner !== scope.owner || batch.table !== scope.table) return null
    return batch
  }

  async detail(id: string): Promise<RowFileBatchRecord | null> {
    return this.view(this.rows.get(id))
  }

  async findActiveView(id: string): Promise<RowFileBatchRecord | null> {
    const row = this.rows.get(id)
    if (!row || row.trashed) return null
    return this.view(row)
  }

  async create(batch: RowFileBatch): Promise<boolean> {
    const state = structuredClone(batch.snapshot())
    // The unique index (owner, key) of the real collection.
    if (
      state.idempotencyKey !== null &&
      (await this.findByIdempotencyKey(state.owner, state.idempotencyKey))
    )
      return false
    const at = this.tick()
    this.rows.set(batch.id, {
      _id: state.id,
      table: state.table,
      archiveStorage: state.archiveStorage,
      entries: state.entries,
      titleFieldId: state.titleFieldId,
      fileFieldId: state.fileFieldId,
      categoryFieldId: state.categoryFieldId,
      categoryIds: state.categoryIds,
      owner: state.owner,
      status: state.status,
      jobId: state.jobId,
      idempotencyKey: state.idempotencyKey,
      counters: state.counters,
      failures: [],
      committedAt: null,
      createdAt: at,
      updatedAt: at,
      trashed: false,
      trashedAt: null,
    })
    return true
  }

  async findByIdempotencyKey(
    owner: string,
    key: string,
  ): Promise<RowFileBatchRecord | null> {
    for (const row of this.rows.values())
      if (row.owner === owner && row.idempotencyKey === key)
        return this.view(row)
    return null
  }

  async savePlan(batch: RowFileBatch): Promise<void> {
    const state = structuredClone(batch.snapshot())
    this.update(batch.id, (row) => {
      row.entries = state.entries
      row.titleFieldId = state.titleFieldId
      row.fileFieldId = state.fileFieldId
      row.categoryFieldId = state.categoryFieldId
      row.categoryIds = state.categoryIds
      row.counters = state.counters
    })
  }

  async claimJob(id: string, jobId: string): Promise<boolean> {
    const row = this.rows.get(id)
    if (!row || row.jobId !== null) return false
    this.update(id, (target) => {
      target.jobId = jobId
    })
    return true
  }

  async jobIdOf(id: string): Promise<string | null> {
    return this.rows.get(id)?.jobId ?? null
  }

  async recordProgress(
    id: string,
    counters: RowFileBatchCounters,
  ): Promise<void> {
    const row = this.rows.get(id)
    if (!row || !RowFileBatch.PROGRESS_STATUSES.includes(row.status)) return
    this.update(id, (target) => {
      target.status = ROW_FILE_BATCH_STATUS.RUNNING
      target.counters = structuredClone(counters)
    })
  }

  async recordOutcome(id: string, outcome: RowFileBatchOutcome): Promise<void> {
    const copy = structuredClone(outcome)
    this.update(id, (row) => {
      row.status = copy.status
      row.archiveStorage = null
      row.failures = copy.failures
      row.counters = copy.counters
      row.committedAt = copy.committedAt
    })
  }

  async markFailed(id: string): Promise<void> {
    this.update(id, (row) => {
      row.status = ROW_FILE_BATCH_STATUS.FAILED
    })
  }

  async releaseArchive(id: string): Promise<void> {
    this.update(id, (row) => {
      row.archiveStorage = null
    })
  }

  async recordEntryStorages(
    id: string,
    storages: ReadonlyArray<RowFileBatchEntryStorage>,
  ): Promise<void> {
    this.update(id, (row) => {
      for (const item of storages) {
        const entry = row.entries[item.index]
        if (entry) entry.storage = item.storage
      }
    })
  }

  async listStale(before: Date, limit: number): Promise<RowFileBatchRecord[]> {
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.updatedAt !== null &&
          row.updatedAt < before &&
          row.status !== ROW_FILE_BATCH_STATUS.RUNNING,
      )
      .slice(0, limit)
      .map((row) => structuredClone(row))
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  /** A write: the change lands and `updatedAt` moves, as on the driver. */
  private update(id: string, change: (row: RowFileBatchRecord) => void): void {
    const row = this.rows.get(id)
    if (!row) return
    change(row)
    row.updatedAt = this.tick()
  }

  private view(row: RowFileBatchRecord | undefined): RowFileBatchRecord | null {
    if (!row) return null
    return structuredClone(row)
  }

  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }
}
