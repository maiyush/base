import { STORAGE_LOCATION } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import type {
  CleanupJobPayload,
  StorageMigrationPlan,
} from '#services/storage-migration-queue/storage-migration-queue.contract'
import { StorageMigrationQueueContract } from '#services/storage-migration-queue/storage-migration-queue.contract'
import { provide } from '#tests/di-fixtures'
import { seedUploaded } from '#tests/storage-fixtures'

import AdministratorStorageMigrationCleanupUseCase from './cleanup.use-case'

/** Everything moved to S3; local holds only the copies to clear. */
function plan(ready: boolean): StorageMigrationPlan {
  return {
    current: STORAGE_LOCATION.S3,
    previous: STORAGE_LOCATION.LOCAL,
    ready,
    activeJob: null,
    counts: { local: 0, s3: 1, total: 1, onPrevious: 0, failed: 0 },
  }
}

function setup(ready = true): {
  readonly storages: StorageMemoryRepository
  readonly enqueued: CleanupJobPayload[]
  readonly useCase: AdministratorStorageMigrationCleanupUseCase
} {
  const storages = new StorageMemoryRepository()
  const enqueued: CleanupJobPayload[] = []
  return {
    storages,
    enqueued,
    useCase: configureServiceTest({
      service: AdministratorStorageMigrationCleanupUseCase,
      mocks: [
        provide(StorageRepository, storages),
        provide(StorageMigrationQueueContract, {
          plan: async (): Promise<StorageMigrationPlan> => plan(ready),
          enqueueCleanup: async (job: CleanupJobPayload): Promise<string> => {
            enqueued.push(job)
            return 'job-1'
          },
        }),
      ],
    }),
  }
}

describe('migration > cleanup', () => {
  it('queues every file of the current driver to clear the old one', async () => {
    const { storages, enqueued, useCase } = setup()
    const moved = await seedUploaded(storages, undefined, STORAGE_LOCATION.S3)

    const result = await useCase.execute({ locale: 'pt-BR', confirm: true })

    expect(result.value).toEqual({ job_id: 'job-1', queued_count: 1 })
    expect(enqueued).toEqual([
      { driver_to_clear: STORAGE_LOCATION.LOCAL, file_ids: [moved] },
    ])
  })

  it('answers 409 while the migration is not ready', async () => {
    const { storages, enqueued, useCase } = setup(false)
    await seedUploaded(storages, undefined, STORAGE_LOCATION.S3)

    const result = await useCase.execute({ locale: 'pt-BR', confirm: true })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CLEANUP_NOT_READY',
    })
    expect(enqueued).toEqual([])
  })

  it('answers 400 when no file is on the current driver', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({ locale: 'pt-BR', confirm: true })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'NO_FILES_TO_CLEANUP',
    })
  })
})
