import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import React from 'react'
import { toast } from 'sonner'

import { useJobSocket } from '#/hooks/use-job-socket'
import type { JobSocketState } from '#/hooks/use-job-socket'
import { apiPath } from '#/integrations/tanstack-query/http'
import { invalidateResources } from '#/integrations/tanstack-query/invalidate'
import { useTableRowsImportCsvMutation } from '#/integrations/tanstack-query/mutations/row'
import { rowCsvImportStatusQueryOptions } from '#/integrations/tanstack-query/queries/row'
import type {
  CsvImportCompletedEvent,
  CsvImportErrorEvent,
} from '#/integrations/tanstack-query/queries/row'
import { downloadCsvFromApi } from '#/lib/csv-export'
import { apiErrorMessage, handleApiError } from '#/lib/handle-api-error'
import { shapeGuard } from '#/lib/payload-guard'
import { progressPercent } from '#/lib/progress'
import { m } from '#/paraglide/messages.js'

const CSV_IMPORT_NAMESPACE = '/csv-import'

type CsvImportProgressEvent = {
  job_id: string
  processed: number
  total: number
}

const CSV_IMPORT_GUARDS = {
  progress: shapeGuard<CsvImportProgressEvent>({
    job_id: 'string',
    processed: 'number',
    total: 'number',
  }),
  completed: shapeGuard<CsvImportCompletedEvent>({
    job_id: 'string',
    imported: 'number',
    skipped: 'number',
    total: 'number',
    errors: 'array?',
    ignoredColumns: 'array?',
  }),
  error: shapeGuard<CsvImportErrorEvent>({
    job_id: 'string',
    message: 'string',
    cause: 'string',
  }),
}

type CsvImportSocketState = JobSocketState<
  CsvImportProgressEvent,
  CsvImportCompletedEvent,
  CsvImportErrorEvent
>

/**
 * The job socket with HTTP polling as backup: the first outcome to arrive
 * wins. The socket alone left the dialog with no progress or summary when
 * the connection did not come up.
 */
export function useCsvImportSocket(
  baseUrl: string,
  slug: string,
  jobId: string | null,
): CsvImportSocketState {
  const socket = useJobSocket<
    CsvImportProgressEvent,
    CsvImportCompletedEvent,
    CsvImportErrorEvent
  >(CSV_IMPORT_NAMESPACE, baseUrl, jobId, CSV_IMPORT_GUARDS)

  const settledBySocket = Boolean(socket.completed || socket.error)

  let pollJobId: string | null = null
  if (!settledBySocket) pollJobId = jobId
  const polled = useQuery(rowCsvImportStatusQueryOptions(slug, pollJobId))

  if (settledBySocket || !polled.data) return socket

  if (polled.data.status === 'completed')
    return { ...socket, completed: polled.data.result }

  if (polled.data.status === 'error')
    return { ...socket, error: polled.data.result }

  return socket
}

const rootApi = getRouteApi('__root__')

export type CsvImportPhase =
  'idle' | 'uploading' | 'processing' | 'done' | 'error'

/**
 * The whole flow of importing rows via CSV: file, upload, job socket,
 * summary and error. It was the same state written twice: in the table dialog
 * and in the import/export tool section.
 */
export function useCsvRowsImport(slug: string | null): {
  phase: CsvImportPhase
  file: File | null
  errorMsg: string | null
  result: CsvImportCompletedEvent | null
  progress: CsvImportProgressEvent | null
  percent: number
  selectFile: (file: File | null) => void
  submit: () => Promise<void>
  reset: () => void
  downloadTemplate: () => Promise<void>
} {
  const queryClient = useQueryClient()
  const { baseUrl } = rootApi.useLoaderData()

  const [file, setFile] = React.useState<File | null>(null)
  const [phase, setPhase] = React.useState<CsvImportPhase>('idle')
  const [jobId, setJobId] = React.useState<string | null>(null)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)
  // Copy of `completed`: when leaving `processing` the socket turns off and clears
  // its own state, and the summary vanished with it.
  const [result, setResult] = React.useState<CsvImportCompletedEvent | null>(
    null,
  )

  let activeJobId: string | null = null
  if (phase === 'processing') activeJobId = jobId
  const socket = useCsvImportSocket(baseUrl, slug ?? '', activeJobId)

  const importCsv = useTableRowsImportCsvMutation()

  // The outcome the socket (or polling) delivered becomes screen state in
  // render itself, without an effect: "adjusting state when a prop changes"
  // (react.dev/learn/you-might-not-need-an-effect). The effect below keeps only
  // what leaves React: cache and toast.
  const [seenOutcome, setSeenOutcome] = React.useState({
    completed: socket.completed,
    error: socket.error,
  })
  if (
    socket.completed !== seenOutcome.completed ||
    socket.error !== seenOutcome.error
  ) {
    setSeenOutcome({ completed: socket.completed, error: socket.error })
    if (socket.completed) {
      setResult(socket.completed)
      setPhase('done')
    }
    if (socket.error) {
      setPhase('error')
      setErrorMsg(socket.error.message)
    }
  }

  React.useEffect((): void => {
    if (!socket.completed) return
    if (slug) {
      void invalidateResources(queryClient, [['rowLists', slug]])
    }
    toast.success(m.kit_use_csv_import_socket_import_completed(), {
      description: m.kit_use_csv_import_socket_imported_skipped({
        imported: socket.completed.imported,
        skipped: socket.completed.skipped,
      }),
    })
  }, [socket.completed, slug, queryClient])

  function selectFile(selected: File | null): void {
    setFile(selected)
    setPhase('idle')
    setErrorMsg(null)
  }

  async function submit(): Promise<void> {
    if (!file || !slug) return
    setPhase('uploading')
    try {
      const uploaded = await importCsv.mutateAsync({ slug, file })
      setJobId(uploaded.jobId)
      setPhase('processing')
    } catch (error) {
      setPhase('error')
      // The server message says what to fix in the file; the fixed text is only
      // for a failure that did not come from the API.
      setErrorMsg(
        apiErrorMessage(
          error,
          m.feedback_use_csv_import_socket_error_starting_import_try_again(),
        ),
      )
    }
  }

  function reset(): void {
    setFile(null)
    setPhase('idle')
    setJobId(null)
    setErrorMsg(null)
    setResult(null)
  }

  async function downloadTemplate(): Promise<void> {
    if (!slug) return
    try {
      await downloadCsvFromApi(
        apiPath`/tables/${slug}/rows/imports/csv/template`,
        {},
        `template-${slug}.csv`,
      )
    } catch (error) {
      handleApiError(error, {
        context:
          m.feedback_use_csv_import_socket_error_downloading_csv_template(),
      })
    }
  }

  return {
    phase,
    file,
    errorMsg,
    result,
    progress: socket.progress,
    percent: progressPercent(
      socket.progress?.processed ?? 0,
      socket.progress?.total ?? 0,
    ),
    selectFile,
    submit,
    reset,
    downloadTemplate,
  }
}
