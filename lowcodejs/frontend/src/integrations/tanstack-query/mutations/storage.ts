import { useMutation } from '@tanstack/react-query'
import type { UseMutationResult } from '@tanstack/react-query'

import type { HTTPError } from '../http'
import { apiPath, request } from '../http'
import type { MutationProps } from './_shared'

// -------------------------------------------------------------------------
// use-storage-migration-cleanup
// -------------------------------------------------------------------------

/** The enqueued job: cleanup and migration respond with the same shape. */
export type StorageMigrationJobResponse = {
  job_id: string
  queued_count: number
}

export type StorageMigrationCleanupResponse = StorageMigrationJobResponse

type CleanupEnvelope = { data: StorageMigrationCleanupResponse }

type UseStorageMigrationCleanupProps = MutationProps<
  StorageMigrationCleanupResponse,
  void
>

export function useStorageMigrationCleanupMutation(
  options?: UseStorageMigrationCleanupProps,
): UseMutationResult<
  StorageMigrationCleanupResponse,
  HTTPError,
  void,
  unknown
> {
  return useMutation<StorageMigrationCleanupResponse, HTTPError, void>({
    ...options,
    mutationFn: async function () {
      const response = await request<CleanupEnvelope>(
        '/storage/migration/cleanup',
        {
          method: 'POST',
          body: JSON.stringify({ confirm: true }),
        },
      )
      return response.data
    },
  })
}

// -------------------------------------------------------------------------
// use-storage-migration-start
// -------------------------------------------------------------------------

export type StorageMigrationStartPayload = {
  concurrency?: number
  retry_failed_only?: boolean
}

export type StorageMigrationStartResponse = StorageMigrationJobResponse

type UseStorageMigrationStartResponse = { data: StorageMigrationStartResponse }

type UseStorageMigrationStartProps = MutationProps<
  StorageMigrationStartResponse,
  StorageMigrationStartPayload
>

export function useStorageMigrationStartMutation(
  options?: UseStorageMigrationStartProps,
): UseMutationResult<
  StorageMigrationStartResponse,
  HTTPError,
  StorageMigrationStartPayload,
  unknown
> {
  return useMutation<
    StorageMigrationStartResponse,
    HTTPError,
    StorageMigrationStartPayload
  >({
    ...options,
    mutationFn: async function (payload: StorageMigrationStartPayload) {
      const response = await request<UseStorageMigrationStartResponse>(
        '/storage/migration/start',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      )
      return response.data
    },
  })
}

// -------------------------------------------------------------------------
// use-storage-delete
// -------------------------------------------------------------------------

type StorageDeletePayload = { storageId: string }

export function useStorageDeleteMutation(
  options?: MutationProps<void, StorageDeletePayload>,
): UseMutationResult<void, HTTPError, StorageDeletePayload> {
  return useMutation<void, HTTPError, StorageDeletePayload>({
    ...options,
    mutationFn: async function ({ storageId }) {
      await request<void>(apiPath`/storage/${storageId}`, {
        method: 'DELETE',
      })
    },
  })
}
