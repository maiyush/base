import { useEffect, useState } from 'react'

import { useSocketWorkspace } from '#/hooks/use-workspace-slug'
import { openSocket, socketsClosed } from '#/lib/socket-registry'

/**
 * The three events every backend job namespace emits. The name is the same
 * in all of them (`csv-import`, `row-file-batch`, `table-file-import`); what changes is
 * each one's body.
 */
const JOB_EVENT = {
  PROGRESS: 'progress',
  COMPLETED: 'completed',
  ERROR: 'error',
} as const

/** Every job event carries the id of the job it belongs to. */
type JobEvent = { job_id: string }

export type JobSocketState<
  TProgress extends JobEvent,
  TCompleted extends JobEvent,
  TError extends JobEvent,
> = {
  isConnected: boolean
  progress: TProgress | null
  completed: TCompleted | null
  error: TError | null
}

/**
 * The guard of each event: the socket payload arrives `unknown` and only enters the
 * state after being checked (`typescript.md` §2). Each job declares its own,
 * with `shapeGuard` over its own type.
 */
export type JobSocketGuards<
  TProgress extends JobEvent,
  TCompleted extends JobEvent,
  TError extends JobEvent,
> = {
  readonly progress: (value: unknown) => value is TProgress
  readonly completed: (value: unknown) => value is TCompleted
  readonly error: (value: unknown) => value is TError
}

/** No job, or a new job: nothing connected, nothing received. */
const INITIAL_STATE = {
  isConnected: false,
  progress: null,
  completed: null,
  error: null,
} satisfies JobSocketState<JobEvent, JobEvent, JobEvent>

/**
 * The socket cycle of a backend job: connects to the namespace, joins the job
 * room (`join`) and keeps the last progress, the outcome and the error, only those of
 * the requested `jobId`. `jobId = null` disconnects and resets.
 *
 * It was the repeated body of `useCsvImportSocket`, `useRowFileBatchSocket` and
 * `useTableFileImportSocket`; the three now only declare namespace and types.
 *
 * The server memoizes the final event for a while, so joining the room after
 * the job ended still delivers the outcome; that is what makes reopening the screen show
 * "completed" instead of a stuck bar.
 */
export function useJobSocket<
  TProgress extends JobEvent,
  TCompleted extends JobEvent,
  TError extends JobEvent,
>(
  namespace: string,
  baseUrl: string,
  jobId: string | null,
  guards: JobSocketGuards<TProgress, TCompleted, TError>,
): JobSocketState<TProgress, TCompleted, TError> {
  const { workspaceId, ready: workspaceReady } = useSocketWorkspace()
  const [state, setState] =
    useState<JobSocketState<TProgress, TCompleted, TError>>(INITIAL_STATE)

  useEffect((): (() => void) => {
    if (jobId === null) return (): void => undefined
    if (!workspaceReady) return (): void => undefined
    if (socketsClosed()) return (): void => undefined

    const { socket, close } = openSocket(`${baseUrl}${namespace}`, workspaceId)

    socket.on('connect', (): void => {
      setState((prev) => ({ ...prev, isConnected: true }))
      socket.emit('join', jobId)
    })

    socket.on('disconnect', (): void => {
      setState((prev) => ({ ...prev, isConnected: false }))
    })

    socket.on(JOB_EVENT.PROGRESS, (evt: unknown): void => {
      if (!guards.progress(evt) || evt.job_id !== jobId) return
      setState((prev) => ({ ...prev, progress: evt }))
    })

    socket.on(JOB_EVENT.COMPLETED, (evt: unknown): void => {
      if (!guards.completed(evt) || evt.job_id !== jobId) return
      setState((prev) => ({ ...prev, completed: evt }))
    })

    socket.on(JOB_EVENT.ERROR, (evt: unknown): void => {
      if (!guards.error(evt) || evt.job_id !== jobId) return
      setState((prev) => ({ ...prev, error: evt }))
    })

    // Every new job starts from zero: without this the previous job's `completed`
    // showed up as the next one's outcome until its first event arrived. Only
    // the socket fills the state, so clearing it in its cleanup is enough, without
    // a synchronous `setState` in the effect body
    // (react.dev/reference/eslint-plugin-react-hooks/lints/set-state-in-effect).
    return (): void => {
      close()
      setState(INITIAL_STATE)
    }
    // `workspaceId` goes into the deps because it goes in the `io()` `auth`: without it
    // here, switching workspaces does not reconnect and the socket stays in the
    // previous workspace room. The guards are module constants of each job.
  }, [baseUrl, jobId, namespace, workspaceId, workspaceReady, guards])

  return state
}
