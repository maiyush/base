import { queryOptions } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { shapeGuard } from '#/lib/payload-guard'
import type { AdministratorSettingShowResponse } from '@lowcodejs/shared'

import { requestChecked } from '../http'
import type { ReadOptions } from './_shared'

export type StorageDriver = AdministratorSettingShowResponse['STORAGE_DRIVER']

export type StorageMigrationFileStatus =
  'idle' | 'pending' | 'in_progress' | 'failed'

export type StorageMigrationStatus = {
  current_driver: StorageDriver
  previous_driver: StorageDriver
  total_files: number
  by_location: Record<StorageDriver, number>
  by_status: Record<StorageMigrationFileStatus, number>
  migration_in_progress: boolean
  active_job_id: string | null
  last_run_at: string | null
  can_cleanup: boolean
}

// ---------------------------------------------------------------------------
// /storage/migration
// ---------------------------------------------------------------------------

const isStorageMigrationStatus = shapeGuard<{ data: StorageMigrationStatus }>({
  data: 'object',
})

export const storageMigrationStatusQueryOptions = (): ReadOptions<
  StorageMigrationStatus,
  ReturnType<typeof queryKeys.storageMigration.status>
> =>
  queryOptions({
    queryKey: queryKeys.storageMigration.status(),
    queryFn: async ({ signal }) => {
      const response = await requestChecked(
        '/storage/migration/status',
        isStorageMigrationStatus,
        { signal },
      )
      return response.data
    },
    // Short on purpose: it is the status of a running process.
    staleTime: 5 * 1000,
  })
