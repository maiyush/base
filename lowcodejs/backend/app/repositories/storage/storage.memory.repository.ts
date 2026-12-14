import {
  STORAGE_MIGRATION_STATUS,
  STORAGE_OPTIMIZATION,
  STORAGE_STATUS,
} from '@lowcodejs/shared'
import type {
  Storage as StorageRecord,
  TStorageLocation,
  TStorageMigrationStatus,
} from '@lowcodejs/shared'

import { Storage } from '#domain/storage/storage.entity'
import { Env } from '#start/env'

import type {
  StorageChangesCriteria,
  StorageOwnerScope,
  StorageReaderScope,
  StorageStoredInput,
} from './storage.repository'
import { StorageRepository } from './storage.repository'

/**
 * `StorageRepository` over a `Map`, for the unit specs (`domain.md` §5.3). It
 * keeps the stored shape, so the views come straight from it; every write and
 * read goes through `structuredClone`. One workspace only: `listOfWorkspace`
 * answers every file.
 */
export class StorageMemoryRepository extends StorageRepository {
  private readonly rows = new Map<string, StorageRecord>()
  private sequence = 0
  private clock = 0

  nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  async create(storage: Storage): Promise<void> {
    const state = structuredClone(storage.snapshot())
    const at = this.tick()
    this.rows.set(state.id, {
      _id: state.id,
      url: Env.APP_SERVER_URL.concat('/storage/').concat(state.filename),
      filename: state.filename,
      mimetype: state.mimetype,
      originalName: state.originalName,
      size: state.size,
      location: state.location,
      migration_status: STORAGE_MIGRATION_STATUS.IDLE,
      migrated_at: null,
      status: state.status,
      uploadId: state.uploadId,
      partSize: state.partSize,
      optimization: state.optimization,
      owner: state.owner,
      createdAt: at,
      updatedAt: at,
      trashed: false,
      trashedAt: null,
    })
  }

  async recordStored(input: StorageStoredInput): Promise<string> {
    const storage = Storage.stored({ id: this.nextId(), ...input })
    await this.create(storage)
    return storage.id
  }

  async claimCompletion(storage: Storage): Promise<StorageRecord | null> {
    const row = this.rows.get(storage.id)
    if (!row || row.status !== STORAGE_STATUS.PENDING) return null
    const state = storage.snapshot()
    return this.change(row, {
      status: state.status,
      size: state.size,
      uploadId: state.uploadId,
    })
  }

  async detail(id: string): Promise<StorageRecord | null> {
    return this.view(this.rows.get(id))
  }

  async findActive(id: string): Promise<StorageRecord | null> {
    return this.view(this.live(this.rows.get(id)))
  }

  async findActiveByFilename(filename: string): Promise<StorageRecord | null> {
    const found = [...this.rows.values()].find(
      (row) => row.filename === filename && !row.trashed,
    )
    return this.view(found)
  }

  async findPendingOwned(scope: StorageOwnerScope): Promise<Storage | null> {
    const row = this.live(this.rows.get(scope.id))
    if (!row || row.owner !== scope.owner) return null
    if (row.status !== STORAGE_STATUS.PENDING) return null
    return Storage.restore({
      id: row._id,
      filename: row.filename,
      mimetype: row.mimetype,
      originalName: row.originalName,
      size: row.size,
      location: row.location,
      status: row.status,
      uploadId: row.uploadId,
      partSize: row.partSize,
      optimization: row.optimization,
      owner: row.owner,
    })
  }

  async findUploaded(scope: StorageReaderScope): Promise<StorageRecord | null> {
    const row = this.readable(scope)
    if (!row || row.status !== STORAGE_STATUS.UPLOADED) return null
    return this.view(row)
  }

  async findVisible(scope: StorageReaderScope): Promise<StorageRecord | null> {
    return this.view(this.readable(scope))
  }

  async hasSettledOwned(scope: StorageOwnerScope): Promise<boolean> {
    const row = this.rows.get(scope.id)
    if (!row || row.owner !== scope.owner) return false
    return row.status !== STORAGE_STATUS.PENDING
  }

  async uploadedOwnedIds(
    ids: ReadonlyArray<string>,
    owner: string,
  ): Promise<Set<string>> {
    const owned = new Set<string>()
    for (const id of ids) {
      const row = this.live(this.rows.get(id))
      if (!row || row.owner !== owner) continue
      if (row.status === STORAGE_STATUS.UPLOADED) owned.add(id)
    }
    return owned
  }

  async listChanges(
    criteria: StorageChangesCriteria,
  ): Promise<StorageRecord[]> {
    const since = criteria.since
    return [...this.rows.values()]
      .filter((row) => row.status !== STORAGE_STATUS.PENDING)
      .filter((row) => criteria.owner === null || row.owner === criteria.owner)
      .filter(
        (row) => !since || (row.updatedAt !== null && row.updatedAt > since),
      )
      .sort((a, b) => this.time(a.updatedAt) - this.time(b.updatedAt))
      .slice(0, criteria.limit)
      .map((row) => structuredClone(row))
  }

  async listPendingCreatedBefore(cutoff: Date): Promise<StorageRecord[]> {
    return [...this.rows.values()]
      .filter((row) => row.status === STORAGE_STATUS.PENDING)
      .filter((row) => row.createdAt < cutoff)
      .map((row) => structuredClone(row))
  }

  async markOrphaned(ids: ReadonlyArray<string>, at: Date): Promise<void> {
    for (const id of ids) {
      const row = this.rows.get(id)
      if (row && !row.orphanedAt) this.change(row, { orphanedAt: at })
    }
  }

  async listOrphanedBefore(cutoff: Date): Promise<StorageRecord[]> {
    return [...this.rows.values()]
      .filter((row) => row.orphanedAt && row.orphanedAt < cutoff)
      .map((row) => structuredClone(row))
  }

  async clearOrphaned(id: string): Promise<void> {
    const row = this.rows.get(id)
    if (row) this.change(row, { orphanedAt: null })
  }

  async listOfWorkspace(): Promise<StorageRecord[]> {
    return [...this.rows.values()].map((row) => structuredClone(row))
  }

  async findAwaitingOptimization(id: string): Promise<StorageRecord | null> {
    const row = this.live(this.rows.get(id))
    if (!row || row.status !== STORAGE_STATUS.UPLOADED) return null
    if (row.optimization !== STORAGE_OPTIMIZATION.PENDING) return null
    return this.view(row)
  }

  async recordOptimized(
    id: string,
    size: number,
  ): Promise<StorageRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return this.change(row, {
      size,
      mimetype: 'image/webp',
      optimization: STORAGE_OPTIMIZATION.DONE,
    })
  }

  async recordOptimizationFailed(id: string): Promise<StorageRecord | null> {
    const row = this.rows.get(id)
    if (!row) return null
    return this.change(row, { optimization: STORAGE_OPTIMIZATION.FAILED })
  }

  async markMigrating(id: string, source: TStorageLocation): Promise<void> {
    const row = this.rows.get(id)
    if (!row) return
    this.change(row, {
      location: source,
      migration_status: STORAGE_MIGRATION_STATUS.IN_PROGRESS,
    })
  }

  async markMigrated(
    id: string,
    target: TStorageLocation,
    at: Date,
  ): Promise<void> {
    const row = this.rows.get(id)
    if (!row) return
    this.change(row, {
      location: target,
      migration_status: STORAGE_MIGRATION_STATUS.IDLE,
      migrated_at: at,
    })
  }

  async markMigrationFailed(
    id: string,
    source: TStorageLocation,
  ): Promise<void> {
    const row = this.rows.get(id)
    if (!row) return
    this.change(row, {
      location: source,
      migration_status: STORAGE_MIGRATION_STATUS.FAILED,
    })
  }

  async failInterruptedMigrations(): Promise<number> {
    const interrupted = [...this.rows.values()].filter(
      (row) => row.migration_status === STORAGE_MIGRATION_STATUS.IN_PROGRESS,
    )
    for (const row of interrupted)
      this.change(row, { migration_status: STORAGE_MIGRATION_STATUS.FAILED })
    return interrupted.length
  }

  async countAtLocation(location: TStorageLocation): Promise<number> {
    return [...this.rows.values()].filter((row) => row.location === location)
      .length
  }

  async countMigratedTo(location: TStorageLocation): Promise<number> {
    return [...this.rows.values()].filter(
      (row) =>
        row.location === location &&
        row.migrated_at !== null &&
        row.migrated_at !== undefined,
    ).length
  }

  async countByMigrationStatus(
    status: TStorageMigrationStatus,
  ): Promise<number> {
    return [...this.rows.values()].filter(
      (row) => row.migration_status === status,
    ).length
  }

  async idsAtLocation(location: TStorageLocation): Promise<string[]> {
    return this.sortedIds((row) => row.location === location)
  }

  async idsWithFailedMigration(): Promise<string[]> {
    return this.sortedIds(
      (row) => row.migration_status === STORAGE_MIGRATION_STATUS.FAILED,
    )
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id)
  }

  async deletePending(id: string): Promise<boolean> {
    const row = this.rows.get(id)
    if (!row || row.status !== STORAGE_STATUS.PENDING) return false
    this.rows.delete(id)
    return true
  }

  /** Moves a row to the trash, for the specs that need one there. */
  trash(id: string): void {
    const row = this.rows.get(id)
    if (!row) return
    this.change(row, { trashed: true, trashedAt: new Date(row.createdAt) })
  }

  private sortedIds(match: (row: StorageRecord) => boolean): string[] {
    return [...this.rows.values()]
      .filter(match)
      .map((row) => row._id)
      .sort()
  }

  private readable(scope: StorageReaderScope): StorageRecord | undefined {
    const row = this.live(this.rows.get(scope.id))
    if (!row) return undefined
    if (scope.owner !== null && row.owner !== scope.owner) return undefined
    return row
  }

  private live(row: StorageRecord | undefined): StorageRecord | undefined {
    if (!row || row.trashed) return undefined
    return row
  }

  private change(
    row: StorageRecord,
    changes: Partial<StorageRecord>,
  ): StorageRecord {
    const next = { ...row, ...structuredClone(changes), updatedAt: this.tick() }
    this.rows.set(row._id, next)
    return structuredClone(next)
  }

  private view(row: StorageRecord | undefined): StorageRecord | null {
    if (!row) return null
    return structuredClone(row)
  }

  private time(at: Date | null): number {
    if (!at) return 0
    return at.getTime()
  }

  private tick(): Date {
    this.clock += 1
    return new Date(Date.UTC(2026, 0, 1) + this.clock)
  }
}
