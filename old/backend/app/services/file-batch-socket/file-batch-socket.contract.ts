import type { Namespace, Server as SocketIOServer } from 'socket.io'

import type { StoredFinalEvent as JobStoredFinalEvent } from '#services/job-room-namespace/job-room-namespace.service'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

export const ROW_FILE_BATCH_NAMESPACE = '/row-file-batch'

// snake_case fields: it is the wire format of the other namespaces, and the client
// already reads it that way.
export type RowFileBatchProgressEvent = {
  job_id: string
  processed: number
  total: number
  errors: number
}

export type RowFileBatchCompletedEvent = {
  job_id: string
  table_slug: string
  created: number
  errors: number
  total: number
  /** `true` when some file failed: the screen shows the list. */
  partial: boolean
}

export type StoredFinalEvent = JobStoredFinalEvent<RowFileBatchCompletedEvent>

export abstract class FileBatchSocketContract {
  abstract init(io: SocketIOServer, decode: JwtDecoder): Namespace
  abstract namespace(): Namespace | null

  /**
   * Memoizes the final event for whoever joins the room after the job finished.
   * Without this, closing the tab and coming back leaves the screen without any outcome.
   */
  abstract storeResult(jobId: string, result: StoredFinalEvent): void
}
