import { useJobSocket } from '#/hooks/use-job-socket'
import type { JobSocketState } from '#/hooks/use-job-socket'
import { shapeGuard } from '#/lib/payload-guard'

const ROW_FILE_BATCH_NAMESPACE = '/row-file-batch'

/**
 * Fields in `snake_case` because that is the wire format of the backend namespaces,
 * the same as `use-table-file-import-socket`. Translating to camelCase here would only
 * create a second spelling for the same event.
 */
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

export type RowFileBatchErrorEvent = {
  job_id: string
  message: string
  /** The server HTTPException `code`. It stays in the event for diagnosis. */
  cause: string
}

const ROW_FILE_BATCH_GUARDS = {
  progress: shapeGuard<RowFileBatchProgressEvent>({
    job_id: 'string',
    processed: 'number',
    total: 'number',
    errors: 'number',
  }),
  completed: shapeGuard<RowFileBatchCompletedEvent>({
    job_id: 'string',
    table_slug: 'string',
    created: 'number',
    errors: 'number',
    total: 'number',
    partial: 'boolean',
  }),
  error: shapeGuard<RowFileBatchErrorEvent>({
    job_id: 'string',
    message: 'string',
    cause: 'string',
  }),
}

type RowFileBatchSocketState = JobSocketState<
  RowFileBatchProgressEvent,
  RowFileBatchCompletedEvent,
  RowFileBatchErrorEvent
>

/**
 * Real-time progress of the record creation.
 *
 * The server memoizes the final event for a while, so joining the room after
 * the job ended still delivers the outcome; that is what makes reopening the modal
 * show "completed" instead of a stuck bar.
 */
export function useRowFileBatchSocket(
  baseUrl: string,
  jobId: string | null,
): RowFileBatchSocketState {
  return useJobSocket(
    ROW_FILE_BATCH_NAMESPACE,
    baseUrl,
    jobId,
    ROW_FILE_BATCH_GUARDS,
  )
}
