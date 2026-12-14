import { STORAGE_LOCATION } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import SettingService from '#services/setting/setting.service'
import type { StorageMigrationPlan } from '#services/storage-migration-queue/storage-migration-queue.contract'
import { StorageMigrationQueueContract } from '#services/storage-migration-queue/storage-migration-queue.contract'
import { provide } from '#tests/di-fixtures'
import { seedUploaded } from '#tests/storage-fixtures'

import AdministratorStorageMigrationStatusUseCase from './status.use-case'

const LAST_RUN = new Date(Date.UTC(2026, 5, 1))

const PLAN: StorageMigrationPlan = {
  current: STORAGE_LOCATION.S3,
  previous: STORAGE_LOCATION.LOCAL,
  ready: false,
  activeJob: null,
  counts: { local: 3, s3: 0, total: 3, onPrevious: 3, failed: 1 },
}

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly useCase: AdministratorStorageMigrationStatusUseCase
} {
  const storages = new StorageMemoryRepository()
  return {
    storages,
    useCase: configureServiceTest({
      service: AdministratorStorageMigrationStatusUseCase,
      mocks: [
        provide(StorageRepository, storages),
        provide(StorageMigrationQueueContract, {
          plan: async (): Promise<StorageMigrationPlan> => PLAN,
        }),
        provide(SettingService, {
          current: async (): Promise<object> => ({
            STORAGE_MIGRATION_LAST_RUN_AT: LAST_RUN,
          }),
        }),
      ],
    }),
  }
}

describe('migration > status', () => {
  it('counts the files by migration status, next to the plan', async () => {
    const { storages, useCase } = setup()
    await seedUploaded(storages)
    const moving = await seedUploaded(storages)
    const failed = await seedUploaded(storages)
    await storages.markMigrating(moving, STORAGE_LOCATION.LOCAL)
    await storages.markMigrationFailed(failed, STORAGE_LOCATION.LOCAL)

    const result = await useCase.execute({ locale: 'pt-BR' })

    expect(result.value).toEqual({
      current_driver: STORAGE_LOCATION.S3,
      previous_driver: STORAGE_LOCATION.LOCAL,
      total_files: 3,
      by_location: { local: 3, s3: 0 },
      by_status: { idle: 1, pending: 0, in_progress: 1, failed: 1 },
      migration_in_progress: false,
      active_job_id: null,
      last_run_at: LAST_RUN,
      can_cleanup: false,
    })
  })
})
