import type { ImportJob } from '#extensions/core/tools/installation-import/ir.types'

import type { ImportJobPatch } from './import-job.repository'
import { ImportJobRepository } from './import-job.repository'

/**
 * `ImportJobRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Reads and writes go through `structuredClone`, so a
 * spec never changes the "database" by reference.
 */
export class ImportJobMemoryRepository extends ImportJobRepository {
  private readonly rows = new Map<string, ImportJob>()
  private sequence = 0

  async createQueued(data: {
    planId: string
    userId: string
  }): Promise<ImportJob> {
    this.sequence += 1
    const row: ImportJob = {
      _id: this.sequence.toString(16).padStart(24, '0'),
      ...data,
      status: 'queued',
      phase: 'queued',
      currentTable: null,
      processed: 0,
      total: 0,
      imported: 0,
      tablesCreated: [],
      fieldsCreated: [],
      failures: [],
      errorCount: 0,
      startedAt: null,
      finishedAt: null,
      createdAt: new Date(Date.UTC(2026, 0, 1) + this.sequence * 1000),
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    }
    this.rows.set(row._id, row)
    return structuredClone(row)
  }

  async findOwned(id: string, userId: string): Promise<ImportJob | null> {
    const row = this.rows.get(id)
    if (!row || row.userId !== userId) return null
    return structuredClone(row)
  }

  async patch(id: string, patch: ImportJobPatch): Promise<void> {
    const row = this.rows.get(id)
    if (!row) return
    Object.assign(row, structuredClone(patch))
  }
}
