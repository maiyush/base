import {
  ArrowRightIcon,
  CheckCircleIcon,
  DownloadIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import type React from 'react'

import { Alert, AlertAction, AlertDescription } from '#/components/ui/alert'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
  ProgressValue,
} from '#/components/ui/progress'
import { Spinner } from '#/components/ui/spinner'
import { useTableFileImportSocket } from '#/hooks/use-table-file-import-socket'
import { tableFileImportStatusQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { cn } from '#/lib/cn'
import { downloadCsvFromApi } from '#/lib/csv-export'
import { detached } from '#/lib/detached'
import { FILE_IMPORT_JOB_STEP, FILE_IMPORT_STATUS } from '#/lib/entity'
import { handleApiError } from '#/lib/handle-api-error'
import { FILE_IMPORT_JOB_STEP_LABELS } from '#/lib/labels'
import { progressPercent } from '#/lib/progress'
import { m } from '#/paraglide/messages.js'

import { useFileImport } from './file-import-context'

const rootApi = getRouteApi('__root__')

/** The three sub-steps, in the order the worker goes through them. */
const JOB_STEPS = [
  FILE_IMPORT_JOB_STEP.CREATING_TABLE,
  FILE_IMPORT_JOB_STEP.CREATING_RELATED_TABLES,
  FILE_IMPORT_JOB_STEP.IMPORTING_RECORDS,
] as const

/** The same order, as a string list: `indexOf` does not accept the literal union. */
const JOB_STEP_ORDER: ReadonlyArray<string> = JOB_STEPS

/**
 * Step 5: the creation happening.
 *
 * Two sources, on purpose. The socket serves this tab while it is open;
 * the status query serves the first paint — before any event
 * arrives — and whoever reloaded the page mid-job. Closing the tab does **not** kill
 * the import: the job belongs to the server, and the outcome stays memorized for whoever
 * comes back.
 */
export function FileImportStepProgress(): React.JSX.Element {
  const { baseUrl } = rootApi.useLoaderData()
  const { importId, jobId } = useFileImport('FileImportStepProgress')

  const socket = useTableFileImportSocket(baseUrl, jobId)
  // The factory `refetchInterval` turns itself off when the status becomes
  // terminal — there is no timer to set up nor to clean up here.
  const status = useQuery(tableFileImportStatusQueryOptions(importId))

  // The outcome comes from the socket **or** the polling: without a socket (reloaded tab,
  // proxy that drops WebSocket) the title stayed "Importando" forever.
  const polled = status.data?.status
  const failed = Boolean(socket.error) || polled === FILE_IMPORT_STATUS.FAILED
  const completed =
    !failed &&
    (Boolean(socket.completed) ||
      polled === FILE_IMPORT_STATUS.COMPLETED ||
      polled === FILE_IMPORT_STATUS.PARTIAL)
  const isFinished = completed || failed

  const processed = socket.progress?.processed ?? status.data?.processed ?? 0
  const total = socket.progress?.total ?? status.data?.total ?? 0
  const errors = socket.progress?.errors ?? status.data?.errors ?? 0
  const currentStep = socket.progress?.step ?? status.data?.step ?? null

  const tableSlug = socket.completed?.table_slug ?? status.data?.tableSlug

  const percent = progressPercent(processed, total)

  async function handleDownloadErrors(): Promise<void> {
    if (!importId) return
    try {
      await downloadCsvFromApi(
        `/tables/imports/${importId}/errors/csv`,
        {},
        'erros-importacao.csv',
      )
    } catch (error) {
      handleApiError(error, {
        context:
          m.feedback_file_import_step_progress_error_downloading_import_errors(),
      })
    }
  }

  return (
    <div
      data-testid="file-import-step-progress"
      className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">
          {!isFinished && m.tables_file_import_step_progress_importing()}
          {completed && m.tables_file_import_step_progress_import_completed()}
          {failed && m.tables_file_import_step_progress_import_failed()}
        </h2>
        <p className="text-sm text-muted-foreground">
          {m.tables_file_import_step_progress_close_tab_import_continues_server()}
        </p>
      </div>

      <ol className="flex flex-col gap-2">
        {JOB_STEPS.map((step) => (
          <li
            key={step}
            data-testid={'file-import-job-step-'.concat(step)}
            aria-current={(step === currentStep && 'step') || undefined}
            className="flex items-center gap-2 text-sm text-muted-foreground aria-[current=step]:font-medium aria-[current=step]:text-foreground"
          >
            {isDone(step, currentStep, isFinished) && (
              <CheckCircleIcon className="size-4 text-success" />
            )}
            {step === currentStep && !isFinished && <Spinner />}
            {!isDone(step, currentStep, isFinished) && step !== currentStep && (
              <span
                aria-hidden
                className="size-4 rounded-full border"
              />
            )}
            {FILE_IMPORT_JOB_STEP_LABELS[step]()}
          </li>
        ))}
      </ol>

      <Progress
        value={percent}
        data-testid="file-import-progress"
      >
        <div className="flex items-center justify-between text-sm">
          <span>
            {m.tables_file_import_step_progress_rows({ processed, total })}
          </span>
          <ProgressValue />
        </div>
        <ProgressTrack>
          <ProgressIndicator />
        </ProgressTrack>
      </Progress>

      {errors > 0 && (
        <Alert
          variant="destructive"
          data-testid="file-import-errors"
          className="border-destructive/40 bg-destructive/5"
        >
          <AlertDescription>
            {m.tables_file_import_step_progress_rows_not_imported({
              count: errors,
            })}
            .
          </AlertDescription>
          <AlertAction>
            <Button
              variant="outline"
              size="sm"
              data-testid="file-import-errors-download-btn"
              onClick={detached(handleDownloadErrors)}
            >
              <DownloadIcon data-icon="inline-start" />
              {m.tables_file_import_step_progress_download_report()}
            </Button>
          </AlertAction>
        </Alert>
      )}

      {failed && (
        <Alert
          variant="destructive"
          className="border-destructive/40 bg-destructive/5"
        >
          <WarningCircleIcon />
          <AlertDescription>
            {socket.error?.message ??
              m.tables_file_import_step_progress_import_failed_before_creating_any()}
          </AlertDescription>
        </Alert>
      )}

      {tableSlug && (
        <Link
          to="/tables/$slug"
          params={{ slug: tableSlug }}
          data-testid="file-import-open-table-link"
          className={cn(
            buttonVariants({ variant: 'link', className: 'self-start px-0' }),
          )}
          data-slot="button"
        >
          {m.tables_file_import_step_progress_open_table()}
          <ArrowRightIcon data-icon="inline-end" />
        </Link>
      )}
    </div>
  )
}

/** A sub-step already gone through: it is before the current one, or the job ended. */
function isDone(
  step: string,
  current: string | null,
  isFinished: boolean,
): boolean {
  if (isFinished) return true
  if (!current) return false

  return JOB_STEP_ORDER.indexOf(step) < JOB_STEP_ORDER.indexOf(current)
}
