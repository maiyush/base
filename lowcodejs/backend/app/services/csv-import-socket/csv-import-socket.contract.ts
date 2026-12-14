import type { Namespace, Server as SocketIOServer } from 'socket.io'

import type { StoredFinalEvent as JobStoredFinalEvent } from '#services/job-room-namespace/job-room-namespace.service'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'

export const CSV_IMPORT_NAMESPACE = '/csv-import'

export type CsvImportProgressEvent = {
  job_id: string
  processed: number
  total: number
}

/**
 * Why a row was left out. `line` is the spreadsheet row (the header is
 * 1); `field` is the field name, empty when the reason is the whole row
 * (permission). A row discarded without a reason was what made the import look
 * like nothing had happened.
 */
export type CsvImportRowError = {
  line: number
  field: string
  value: string
  message: string
}

/** Cap of the error list in the event: the rest only goes into the count. */
export const CSV_IMPORT_ERRORS_LIMIT = 200

export type CsvImportCompletedEvent = {
  job_id: string
  imported: number
  skipped: number
  total: number
  errors: CsvImportRowError[]
  /**
   * File columns that matched a field of a type not yet importable
   * (FILE, FIELD_GROUP). They were left out silently; now the result warns.
   */
  ignoredColumns: string[]
}

export type StoredFinalEvent = JobStoredFinalEvent<CsvImportCompletedEvent>

export type CsvImportSocketInit = {
  namespace: Namespace
  storeResult: (jobId: string, result: StoredFinalEvent) => void
}

/**
 * `/csv-import` namespace: CSV import progress. Restricted to
 * MASTER/ADMINISTRATOR through the group closure. Keeps the final event per job to
 * redeliver to whoever connects after the import finishes.
 */
export abstract class CsvImportSocketContract {
  abstract init(io: SocketIOServer, decode: JwtDecoder): Namespace
  abstract namespace(): Namespace | null

  /** Memoizes the job final event (short TTL) for late delivery. */
  abstract storeResult(jobId: string, result: StoredFinalEvent): void
}
