import { STORAGE_LOCATION } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { ActiveJobInfo } from './storage-migration-queue.contract'
import { StorageMigrationQueueContract } from './storage-migration-queue.contract'
import { StorageMigrationQueueFake } from './storage-migration-queue.fake'

const ACTIVE: ActiveJobInfo = {
  id: 'migrate-job-1',
  name: 'migrate',
  state: 'active',
  progress: 40,
}

describe('StorageMigrationQueueFake', () => {
  it('honors the contract: it is a StorageMigrationQueueContract', () => {
    expect(new StorageMigrationQueueFake()).toBeInstanceOf(
      StorageMigrationQueueContract,
    )
  })

  it('separates migration from cleanup, each job with its own id', async () => {
    const queue = new StorageMigrationQueueFake()

    const migrate = await queue.enqueueMigration({
      source_driver: STORAGE_LOCATION.LOCAL,
      target_driver: STORAGE_LOCATION.S3,
      file_ids: ['file-1'],
      concurrency: 2,
    })
    const cleanup = await queue.enqueueCleanup({
      driver_to_clear: STORAGE_LOCATION.LOCAL,
      file_ids: ['file-1'],
    })

    expect(migrate).not.toBe(cleanup)
    expect(queue.migrations.map((job) => job.file_ids)).toEqual([['file-1']])
    expect(queue.cleanups.map((job) => job.driver_to_clear)).toEqual([
      STORAGE_LOCATION.LOCAL,
    ])
  })

  it('the plan and the active job reflect the state the spec set', async () => {
    const queue = new StorageMigrationQueueFake()
    expect(await queue.getActiveJob()).toBeNull()

    queue.activeJob = ACTIVE
    queue.currentPlan = { ...queue.currentPlan, ready: true }

    expect(await queue.getActiveJob()).toEqual(ACTIVE)
    const plan = await queue.plan()
    expect(plan.activeJob).toEqual(ACTIVE)
    expect(plan.ready).toBe(true)
  })

  it('close marca a fila fechada', async () => {
    const queue = new StorageMigrationQueueFake()

    await queue.close()

    expect(queue.closed).toBe(true)
  })
})
