import type { Namespace, Server as SocketIOServer } from 'socket.io'

import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

export const TABLE_IMPORT_NAMESPACE = '/table-import'

export const TABLE_IMPORT_EVENT = {
  PROGRESS: 'progress',
  COMPLETED: 'completed',
  ERROR: 'error',
} as const

export type TableImportPhase = 'structure' | 'rows' | 'relationships' | 'menus'

export type TableImportProgressEvent = {
  job_id: string
  phase: TableImportPhase
  processed: number
  total: number
  current_table: string | null
  failed: number
}

export type TableImportCompletedEvent = {
  job_id: string
  importedFields: number
  importedRows: number
  importedMenus: number
  tables: Array<{ slug: string; name: string }>
}

export type TableImportErrorEvent = {
  job_id: string
  message: string
}

export type TableImportEvent =
  (typeof TABLE_IMPORT_EVENT)[keyof typeof TABLE_IMPORT_EVENT]

export type TableImportEventPayload =
  TableImportProgressEvent | TableImportCompletedEvent | TableImportErrorEvent

/**
 * `/table-import` namespace: table import progress. Each authenticated
 * socket joins the user's room in the plane (`userPlaneRoom`).
 *
 * First contract + impl pair inside `app/extensions/`; the root was already scanned
 * by `di-registry.ts`, but it had no registration.
 */
export abstract class ImportTableSocketContract {
  abstract init(io: SocketIOServer, decode: JwtDecoder): Namespace

  /** No-op when the namespace is not up yet or there is no `userId`. */
  abstract emit(
    userId: string | undefined,
    event: TableImportEvent,
    payload: TableImportEventPayload,
  ): void
}
