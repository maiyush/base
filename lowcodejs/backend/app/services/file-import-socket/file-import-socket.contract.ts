import type { TTableImportStep } from '@lowcodejs/shared'
import type { Namespace, Server as SocketIOServer } from 'socket.io'

import type { StoredFinalEvent as JobStoredFinalEvent } from '#services/job-room-namespace/job-room-namespace.service'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

export const FILE_IMPORT_NAMESPACE = '/table-file-import'

// snake_case fields: it is the wire format of the other namespaces, and the client
// already reads it that way.
export type FileImportProgressEvent = {
  job_id: string
  step: TTableImportStep
  processed: number
  total: number
  errors: number
}

export type FileImportCompletedEvent = {
  job_id: string
  table_slug: string
  imported: number
  errors: number
  total: number
  /** `true` when some row had an error: the screen shows the report. */
  partial: boolean
}

export type StoredFinalEvent = JobStoredFinalEvent<FileImportCompletedEvent>

export abstract class FileImportSocketContract {
  abstract init(io: SocketIOServer, decode: JwtDecoder): Namespace
  abstract namespace(): Namespace | null

  /**
   * Memoizes the final event for whoever joins the room after the job finished.
   * Without this, closing the tab and coming back leaves the screen without any outcome.
   */
  abstract storeResult(jobId: string, result: StoredFinalEvent): void
}
