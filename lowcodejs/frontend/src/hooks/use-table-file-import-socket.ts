import { useJobSocket } from '#/hooks/use-job-socket'
import type { JobSocketState } from '#/hooks/use-job-socket'
import { shapeGuard } from '#/lib/payload-guard'

const FILE_IMPORT_NAMESPACE = '/table-file-import'

/**
 * Fields in `snake_case` because that is the wire format of the backend namespaces,
 * the same as `use-csv-import-socket`. Translating to camelCase here would only create
 * a second spelling for the same event.
 */
export type TableFileImportProgressEvent = {
  job_id: string
  step: string
  processed: number
  total: number
  errors: number
}

export type TableFileImportCompletedEvent = {
  job_id: string
  table_slug: string
  imported: number
  errors: number
  total: number
  /** `true` when there was a row with an error: the screen shows the report. */
  partial: boolean
}

export type TableFileImportErrorEvent = {
  job_id: string
  message: string
  cause: string
}

const FILE_IMPORT_GUARDS = {
  progress: shapeGuard<TableFileImportProgressEvent>({
    job_id: 'string',
    step: 'string',
    processed: 'number',
    total: 'number',
    errors: 'number',
  }),
  completed: shapeGuard<TableFileImportCompletedEvent>({
    job_id: 'string',
    table_slug: 'string',
    imported: 'number',
    errors: 'number',
    total: 'number',
    partial: 'boolean',
  }),
  error: shapeGuard<TableFileImportErrorEvent>({
    job_id: 'string',
    message: 'string',
    cause: 'string',
  }),
}

type TableFileImportSocketState = JobSocketState<
  TableFileImportProgressEvent,
  TableFileImportCompletedEvent,
  TableFileImportErrorEvent
>

/**
 * Real-time progress of the table creation.
 *
 * The server memoizes the final event for a while, so joining the room after
 * the job ended still delivers the outcome; that is what makes reloading step 5
 * show "completed" instead of a stuck bar.
 */
export function useTableFileImportSocket(
  baseUrl: string,
  jobId: string | null,
): TableFileImportSocketState {
  return useJobSocket(FILE_IMPORT_NAMESPACE, baseUrl, jobId, FILE_IMPORT_GUARDS)
}
