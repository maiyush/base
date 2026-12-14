import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { DateContract } from '#services/date/date.contract'
import DateService from '#services/date/date.service'
import { StorageFake } from '#services/storage/storage.fake'
import StorageReferenceService from '#services/storage-reference/storage-reference.service'
import { provide } from '#tests/di-fixtures'
import { seedUploaded, storageMocks } from '#tests/storage-fixtures'

import StoragePruneService from './storage-prune.service'

const OLD = new Date('2026-01-01T00:00:00Z')
const OPTIONS = { olderThanHours: 24, dryRun: false } as const

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly storage: StorageFake
  /** The files some row still cites. */
  readonly referenced: Set<string>
  readonly service: StoragePruneService
} {
  const storages = new StorageMemoryRepository()
  const storage = new StorageFake()
  const referenced = new Set<string>()
  return {
    storages,
    storage,
    referenced,
    service: configureServiceTest({
      service: StoragePruneService,
      mocks: [
        ...storageMocks({ storages, storage }),
        provide(DateContract, new DateService()),
        provide(StorageReferenceService, {
          isReferencedByRow: async (id: string): Promise<boolean> =>
            referenced.has(id),
        }),
      ],
    }),
  }
}

describe('storages:prune > files a row purge left without a row', () => {
  it('deletes the object and the record when no row cites the file', async () => {
    const { storages, storage, service } = setup()
    const id = await seedUploaded(storages)
    const filename = (await storages.detail(id))?.filename
    await storages.markOrphaned([id], OLD)

    const report = await service.pruneOrphans(OPTIONS)

    expect(report).toEqual({ found: 1, pruned: 1, failed: 0 })
    expect(storage.deleted).toEqual([filename])
    expect(await storages.detail(id)).toBeNull()
  })

  it('keeps the file a clone still cites, and clears the mark', async () => {
    const { storages, storage, referenced, service } = setup()
    const id = await seedUploaded(storages)
    await storages.markOrphaned([id], OLD)
    referenced.add(id)

    const report = await service.pruneOrphans(OPTIONS)

    expect(report).toEqual({ found: 1, pruned: 0, failed: 0 })
    expect(storage.deleted).toEqual([])
    expect((await storages.detail(id))?.orphanedAt).toBeNull()
  })

  it('leaves a fresh orphan for the next round and counts without deleting on dry run', async () => {
    const { storages, storage, service } = setup()
    const fresh = await seedUploaded(storages)
    const old = await seedUploaded(storages)
    await storages.markOrphaned([fresh], new Date())
    await storages.markOrphaned([old], OLD)

    const dry = await service.pruneOrphans({ ...OPTIONS, dryRun: true })
    expect(dry).toEqual({ found: 1, pruned: 0, failed: 0 })

    await service.pruneOrphans(OPTIONS)
    expect(await storages.detail(fresh)).not.toBeNull()
    expect(await storages.detail(old)).toBeNull()
    expect(storage.deleted).toHaveLength(1)
  })

  it('never touches a file that was not stamped', async () => {
    const { storages, service } = setup()
    const id = await seedUploaded(storages)

    expect(await service.pruneOrphans(OPTIONS)).toEqual({
      found: 0,
      pruned: 0,
      failed: 0,
    })
    expect(await storages.detail(id)).not.toBeNull()
  })
})
