import { STORAGE_LOCATION } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import SettingService from '#services/setting/setting.service'
import type { MigrateJobPayload } from '#services/storage-migration-queue/storage-migration-queue.contract'
import { StorageMigrationQueueContract } from '#services/storage-migration-queue/storage-migration-queue.contract'
import { provide } from '#tests/di-fixtures'
import { seedUploaded } from '#tests/storage-fixtures'

import AdministratorStorageMigrationStartUseCase from './start.use-case'

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly enqueued: MigrateJobPayload[]
  readonly useCase: AdministratorStorageMigrationStartUseCase
} {
  const storages = new StorageMemoryRepository()
  const enqueued: MigrateJobPayload[] = []
  return {
    storages,
    enqueued,
    useCase: configureServiceTest({
      service: AdministratorStorageMigrationStartUseCase,
      mocks: [
        provide(StorageRepository, storages),
        provide(StorageMigrationQueueContract, {
          getActiveJob: async (): Promise<null> => null,
          enqueueMigration: async (job: MigrateJobPayload): Promise<string> => {
            enqueued.push(job)
            return 'job-1'
          },
        }),
        // The installation now writes to S3: the files still on local move.
        provide(SettingService, {
          current: async (): Promise<object> => ({
            STORAGE_DRIVER: STORAGE_LOCATION.S3,
          }),
        }),
      ],
    }),
  }
}

describe('migration > start', () => {
  it('queues every file still on the previous driver', async () => {
    const { storages, enqueued, useCase } = setup()
    const local = await seedUploaded(storages)
    await seedUploaded(storages, undefined, STORAGE_LOCATION.S3)

    const result = await useCase.execute({
      locale: 'pt-BR',
      retry_failed_only: false,
      concurrency: 2,
    })

    expect(result.value).toEqual({ job_id: 'job-1', queued_count: 1 })
    expect(enqueued).toEqual([
      {
        source_driver: STORAGE_LOCATION.LOCAL,
        target_driver: STORAGE_LOCATION.S3,
        file_ids: [local],
        concurrency: 2,
      },
    ])
  })

  it('retry queues only the files whose migration failed', async () => {
    const { storages, enqueued, useCase } = setup()
    await seedUploaded(storages)
    const failed = await seedUploaded(storages)
    await storages.markMigrationFailed(failed, STORAGE_LOCATION.LOCAL)

    const result = await useCase.execute({
      locale: 'pt-BR',
      retry_failed_only: true,
      concurrency: 2,
    })

    expect(result.value).toEqual({ job_id: 'job-1', queued_count: 1 })
    expect(enqueued[0]?.file_ids).toEqual([failed])
  })

  it('answers 400 when there is nothing to move', async () => {
    const { enqueued, useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      retry_failed_only: false,
      concurrency: 2,
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'NO_FILES_TO_MIGRATE',
    })
    expect(enqueued).toEqual([])
  })
})
