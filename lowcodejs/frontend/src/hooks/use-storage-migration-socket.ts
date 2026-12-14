import { useEffect, useState } from 'react'

import { useSocketWorkspace } from '#/hooks/use-workspace-slug'
import type { StorageDriver } from '#/integrations/tanstack-query/queries/storage'
import { shapeGuard } from '#/lib/payload-guard'
import { openSocket, socketsClosed } from '#/lib/socket-registry'

export const STORAGE_MIGRATION_NAMESPACE = '/storage-migration'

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
  from: StorageDriver
  to: StorageDriver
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

export type StorageMigrationProgressState = {
  isConnected: boolean
  progress: StorageMigrationProgressEvent | null
  failures: Array<StorageMigrationFileFailedEvent>
  lastCompleted: StorageMigrationCompletedEvent | null
  lastError: StorageMigrationErrorEvent | null
}

// The socket payload arrives `unknown` and only enters the state once checked.
const isProgressEvent = shapeGuard<StorageMigrationProgressEvent>({
  job_id: 'string',
  processed: 'number',
  total: 'number',
  current_filename: 'string|null',
  failed_count: 'number',
  eta_seconds: 'number|null',
})

const isFileFailedEvent = shapeGuard<StorageMigrationFileFailedEvent>({
  _id: 'string',
  filename: 'string',
  error: 'string',
  attempts: 'number',
})

const isCompletedEvent = shapeGuard<StorageMigrationCompletedEvent>({
  job_id: 'string',
  total: 'number',
  succeeded: 'number',
  failed: 'number',
  duration_ms: 'number',
})

const isErrorEvent = shapeGuard<StorageMigrationErrorEvent>({
  job_id: 'string',
  message: 'string',
})

const INITIAL_STATE: StorageMigrationProgressState = {
  isConnected: false,
  progress: null,
  failures: [],
  lastCompleted: null,
  lastError: null,
}

export function useStorageMigrationSocket(
  baseUrl: string,
  enabled: boolean,
): StorageMigrationProgressState {
  const { workspaceId, ready: workspaceReady } = useSocketWorkspace()
  const [state, setState] =
    useState<StorageMigrationProgressState>(INITIAL_STATE)

  useEffect(() => {
    if (!enabled) return
    if (!workspaceReady) return
    if (socketsClosed()) return

    const { socket, close } = openSocket(
      `${baseUrl}${STORAGE_MIGRATION_NAMESPACE}`,
      workspaceId,
    )

    socket.on('connect', () => {
      setState((prev) => ({ ...prev, isConnected: true }))
    })

    socket.on('disconnect', () => {
      setState((prev) => ({ ...prev, isConnected: false }))
    })

    socket.on(STORAGE_MIGRATION_EVENT.PROGRESS, (evt: unknown) => {
      if (!isProgressEvent(evt)) return
      setState((prev) => ({ ...prev, progress: evt }))
    })

    socket.on(STORAGE_MIGRATION_EVENT.FILE_FAILED, (evt: unknown) => {
      if (!isFileFailedEvent(evt)) return
      setState((prev) => ({
        ...prev,
        failures: [...prev.failures, evt],
      }))
    })

    socket.on(STORAGE_MIGRATION_EVENT.COMPLETED, (evt: unknown) => {
      if (!isCompletedEvent(evt)) return
      setState((prev) => ({ ...prev, lastCompleted: evt }))
    })

    socket.on(STORAGE_MIGRATION_EVENT.ERROR, (evt: unknown) => {
      if (!isErrorEvent(evt)) return
      setState((prev) => ({ ...prev, lastError: evt }))
    })

    // Turning off the migration (or switching workspaces) closes the socket and clears the
    // state in the cleanup, without a synchronous `setState` in the effect body
    // (react.dev/reference/eslint-plugin-react-hooks/lints/set-state-in-effect).
    return (): void => {
      close()
      setState(INITIAL_STATE)
    }
    // `workspaceId` goes into the deps because it goes in the `io()` `auth`: without it
    // here, switching workspaces does not reconnect and the socket stays in the
    // previous workspace room.
  }, [baseUrl, enabled, workspaceId, workspaceReady])

  return state
}
