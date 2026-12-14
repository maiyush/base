/**
 * File: driver, migration status and the storage document.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { Base, ValueOf } from './common.js'
import type { STORAGE_LOCATION } from '../enums/storage-location.js'
import type { Merge } from '../merge.js'

// From `@lowcodejs/shared`, the same as the validators' `storageDriver()`.
export const STORAGE_MIGRATION_STATUS = {
  IDLE: 'idle',
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  FAILED: 'failed',
} as const

/**
 * Upload life cycle. `PENDING` is the record created before the binary
 * exists at the destination: the client is still sending the parts. Only
 * `POST /files/:id/complete` promotes it to `UPLOADED`.
 */
export const STORAGE_STATUS = {
  PENDING: 'PENDING',
  UPLOADED: 'UPLOADED',
  FAILED: 'FAILED',
} as const

/** State of the image-to-WebP conversion, which runs in a queue after the complete. */
export const STORAGE_OPTIMIZATION = {
  SKIPPED: 'skipped',
  PENDING: 'pending',
  DONE: 'done',
  FAILED: 'failed',
} as const

export type TStorageLocation = ValueOf<typeof STORAGE_LOCATION>

export type TStorageMigrationStatus = ValueOf<typeof STORAGE_MIGRATION_STATUS>

export type TStorageStatus = ValueOf<typeof STORAGE_STATUS>

export type TStorageOptimization = ValueOf<typeof STORAGE_OPTIMIZATION>

export type Storage = Merge<
  Base,
  {
    url: string
    filename: string
    mimetype: string
    originalName: string
    size: number
    location: TStorageLocation
    migration_status: TStorageMigrationStatus
    /** When the migration worker brought the file to the current driver. */
    migrated_at?: Date | null
    /**
     * When a row purge left the file without its row. `storages:prune` deletes
     * the object only if no row still cites it; a row that does clears the mark.
     */
    orphanedAt?: Date | null
    status: TStorageStatus
    /** Multipart open at the destination. Null on a simple upload and after the complete. */
    uploadId: string | null
    partSize: number | null
    optimization: TStorageOptimization
    owner: string | null
  }
>

/**
 * Images the chat attachment (and the document transcriber) accept. Only the
 * list: the chat also checks the byte signature, the transcriber does not.
 */
export const ALLOWED_IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
])

export const ALLOWED_PDF_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
])

/** Ceiling of the chat attachment, also applied when reading the multipart. */
export const CHAT_MAX_FILE_SIZE = 20 * 1024 * 1024 // 20 MB
