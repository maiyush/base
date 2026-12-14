import type { TStorageLocation } from '@lowcodejs/shared'
import type { Namespace, Server as SocketIOServer } from 'socket.io'

import { TenantScope } from '#core/tenant-scope'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

export const STORAGE_MIGRATION_NAMESPACE = '/storage-migration'

/** The socket room of a storage migration. */
export class StorageMigrationRoom {
  /**
   * Per-plan room inside the migration namespace.
   *
   * Single source, for the same reason as `planeKey`: whoever joins (the socket) and whoever
   * emits (the worker) need to build the same string, and each one building its own is
   * exactly how one of them becomes `"null"` and the other `""`.
   */
  static readonly storageMigrationRoom = (
    workspaceId: string | null | undefined,
  ): string => {
    return `storage-migration:${TenantScope.planeKey(workspaceId)}`
  }
}

export const STORAGE_MIGRATION_EVENT = {
  PROGRESS: 'progress',
  FILE_MIGRATED: 'file_migrated',
  FILE_FAILED: 'file_failed',
  COMPLETED: 'completed',
  ERROR: 'error',
} as const

export type StorageMigrationProgressEvent = {
  job_id: string
  processed: number
  total: number
  current_filename: string | null
  failed_count: number
  eta_seconds: number | null
}

export type StorageMigrationFileMigratedEvent = {
  _id: string
  filename: string
  from: TStorageLocation
  to: TStorageLocation
}

export type StorageMigrationFileFailedEvent = {
  _id: string
  filename: string
  error: string
  attempts: number
}

export type StorageMigrationCompletedEvent = {
  job_id: string
  total: number
  succeeded: number
  failed: number
  duration_ms: number
}

export type StorageMigrationErrorEvent = {
  job_id: string
  message: string
}

/**
 * `/storage-migration` namespace: real-time progress of the file migration
 * between drivers. Restricted to MASTER; the check goes through the group
 * closure, not the JWT `role`.
 */
export abstract class StorageMigrationSocketContract {
  abstract init(io: SocketIOServer, decode: JwtDecoder): Namespace
  abstract namespace(): Namespace | null
}
