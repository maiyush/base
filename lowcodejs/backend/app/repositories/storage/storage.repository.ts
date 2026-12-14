import type {
  Storage as StorageRecord,
  TStorageLocation,
  TStorageMigrationStatus,
} from '@lowcodejs/shared'

import type {
  Storage,
  StorageCreateInput,
} from '#domain/storage/storage.entity'

/**
 * Whose file it is. The owner goes into the lookup (`domain.md` §5.1): another
 * user's file answers `null` like a missing one.
 */
export type StorageOwnerScope = {
  readonly id: string
  readonly owner: string
}

/**
 * Who may see the file: `owner: null` is the privileged reader, who sees
 * every owner's; anyone else sees only their own.
 */
export type StorageReaderScope = {
  readonly id: string
  readonly owner: string | null
}

/** A page of the sync agent's feed. */
export type StorageChangesCriteria = {
  /** `null`: every owner's (privileged reader). */
  readonly owner: string | null
  /** Only what changed after this instant. */
  readonly since?: Date
  readonly limit: number
}

/**
 * A file whose bytes the server itself wrote (`StorageService.saveBuffer`).
 * The service writes it by intent: `services/` does not reach `domain/`.
 */
export type StorageStoredInput = Omit<StorageCreateInput, 'id'>

/**
 * The file metadata of the current workspace (`domain.md` §5), the
 * `storage` collection. The bytes are not here: they are the
 * `StorageContract` (local disk or S3).
 *
 * The routes write through the `Storage` entity; the queue workers, the prune
 * and the `StorageService`, which run outside the domain, write by intent.
 * Reads that answer a route return the response shape (`StorageRecord`). Every
 * read leaves the trash out unless the method says otherwise.
 */
export abstract class StorageRepository {
  /** A fresh id for `Storage.openUpload`. */
  abstract nextId(): string

  abstract create(storage: Storage): Promise<void>

  /** Creates a file born `UPLOADED` and answers its id. */
  abstract recordStored(input: StorageStoredInput): Promise<string>

  /**
   * Writes the completed upload only while the record is still `PENDING`,
   * and answers it as stored. `null`: a concurrent `complete` won the claim,
   * or the record is gone.
   */
  abstract claimCompletion(storage: Storage): Promise<StorageRecord | null>

  /** The file as stored, trash included. */
  abstract detail(id: string): Promise<StorageRecord | null>

  abstract findActive(id: string): Promise<StorageRecord | null>

  abstract findActiveByFilename(filename: string): Promise<StorageRecord | null>

  /** The owner's upload still open (`PENDING`). */
  abstract findPendingOwned(scope: StorageOwnerScope): Promise<Storage | null>

  /** A finished upload (`UPLOADED`) the reader may see. */
  abstract findUploaded(
    scope: StorageReaderScope,
  ): Promise<StorageRecord | null>

  /** Any file the reader may see, whatever its status. */
  abstract findVisible(scope: StorageReaderScope): Promise<StorageRecord | null>

  /**
   * Does the owner have this file past the upload (not `PENDING`), trash
   * included?
   */
  abstract hasSettledOwned(scope: StorageOwnerScope): Promise<boolean>

  /**
   * Which of `ids` are the owner's finished uploads. `PENDING` stays out: an
   * abandoned multipart has a record and no bytes.
   */
  abstract uploadedOwnedIds(
    ids: ReadonlyArray<string>,
    owner: string,
  ): Promise<Set<string>>

  /**
   * What changed after `since`, oldest first, trash included (a trashed file
   * is a change too) and open uploads left out. Up to `limit` items.
   */
  abstract listChanges(
    criteria: StorageChangesCriteria,
  ): Promise<StorageRecord[]>

  /** Open uploads created before `cutoff`, trash included. */
  abstract listPendingCreatedBefore(cutoff: Date): Promise<StorageRecord[]>

  /**
   * A row purge left these files without their row: stamps `at` on each one
   * that is not stamped yet. The object stays; `storages:prune` decides.
   */
  abstract markOrphaned(ids: ReadonlyArray<string>, at: Date): Promise<void>

  /** Files stamped orphan before `cutoff`, trash included. */
  abstract listOrphanedBefore(cutoff: Date): Promise<StorageRecord[]>

  /** Some row cites the file again: it is no longer an orphan. */
  abstract clearOrphaned(id: string): Promise<void>

  /**
   * Every file stamped with the workspace, trash included. The caller runs it
   * outside every plan: the workspace is being erased from another one.
   */
  abstract listOfWorkspace(workspaceId: string): Promise<StorageRecord[]>

  /** The live upload whose WebP conversion is still `PENDING`. */
  abstract findAwaitingOptimization(id: string): Promise<StorageRecord | null>

  /** The conversion wrote a WebP of `size` bytes under the same key. */
  abstract recordOptimized(
    id: string,
    size: number,
  ): Promise<StorageRecord | null>

  /** The conversion failed; the original file is still served. */
  abstract recordOptimizationFailed(id: string): Promise<StorageRecord | null>

  /** The worker starts copying the file, which stays on `source` meanwhile. */
  abstract markMigrating(id: string, source: TStorageLocation): Promise<void>

  abstract markMigrated(
    id: string,
    target: TStorageLocation,
    at: Date,
  ): Promise<void>

  /** Every attempt failed: the file stays on `source`. */
  abstract markMigrationFailed(
    id: string,
    source: TStorageLocation,
  ): Promise<void>

  /**
   * Crash recovery at boot: a file left `in_progress` with no job behind it
   * never moves again, so it turns `failed` and can be retried. Answers how
   * many changed.
   */
  abstract failInterruptedMigrations(): Promise<number>

  /** Trash included, as the migration counts. */
  abstract countAtLocation(location: TStorageLocation): Promise<number>

  /** Files on `location` that the migration worker brought there. */
  abstract countMigratedTo(location: TStorageLocation): Promise<number>

  abstract countByMigrationStatus(
    status: TStorageMigrationStatus,
  ): Promise<number>

  /** Every id on `location`, trash included, each once. */
  abstract idsAtLocation(location: TStorageLocation): Promise<string[]>

  /** Every id whose migration failed, trash included, each once. */
  abstract idsWithFailedMigration(): Promise<string[]>

  /** Deletes for good, whatever the status. */
  abstract delete(id: string): Promise<void>

  /**
   * Deletes only while the upload is still `PENDING`, and answers whether it
   * did: a `complete` that won the race keeps its file.
   */
  abstract deletePending(id: string): Promise<boolean>
}
