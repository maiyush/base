import { STORAGE_OPTIMIZATION, STORAGE_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageFake } from '#services/storage/storage.fake'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageContentService from '#services/storage-content/storage-content.service'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import { StorageOptimizationQueueContract } from '#services/storage-optimization-queue/storage-optimization-queue.contract'
import type { OptimizeJobPayload } from '#services/storage-optimization-queue/storage-optimization-queue.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  OWNER,
  receiveUpload,
  REPORTED_SIZE,
  seedPending,
  STRANGER,
  storageMocks,
} from '#tests/storage-fixtures'

import WorkspaceFileCompleteUseCase from './complete.use-case'

const PARTS = [{ partNumber: 1, eTag: 'etag-1' }]

function setup(
  limit = 1024,
  matches = true,
): {
  readonly storages: StorageMemoryRepository
  readonly storage: StorageFake
  readonly enqueued: OptimizeJobPayload[]
  readonly useCase: WorkspaceFileCompleteUseCase
} {
  const storages = new StorageMemoryRepository()
  const storage = new StorageFake()
  const enqueued: OptimizeJobPayload[] = []
  return {
    storages,
    storage,
    enqueued,
    useCase: configureServiceTest({
      service: WorkspaceFileCompleteUseCase,
      mocks: [
        ...storageMocks({ storages, storage }),
        provide(StorageConfigContract, {
          maxUploadSize: async (): Promise<number> => limit,
        }),
        provide(StorageMetaCacheService, {
          invalidate: (): void => undefined,
        }),
        provide(StorageOptimizationQueueContract, {
          enqueue: async (job: OptimizeJobPayload): Promise<string> => {
            enqueued.push(job)
            return 'job-1'
          },
        }),
        provide(StorageContentService, {
          matchesDeclared: async (): Promise<boolean> => matches,
        }),
      ],
    }),
  }
}

describe('files > complete', () => {
  it('promotes the open upload with the size the destination reported', async () => {
    const { storages, storage, enqueued, useCase } = setup()
    const pending = await seedPending(storages, {
      optimization: STORAGE_OPTIMIZATION.PENDING,
    })
    await receiveUpload(storage, pending)

    const result = await useCase.execute({
      _id: pending.id,
      parts: PARTS,
      actor: actorOf(OWNER),
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(await storages.detail(pending.id)).toEqual(result.value)
    expect(result.value).toMatchObject({
      status: STORAGE_STATUS.UPLOADED,
      size: REPORTED_SIZE,
      uploadId: null,
    })
    expect(enqueued).toEqual([{ storageId: pending.id }])
  })

  it('a retry after completion answers the same record', async () => {
    const { storages, storage, useCase } = setup()
    const pending = await seedPending(storages)
    await receiveUpload(storage, pending)
    const input = { _id: pending.id, parts: PARTS, actor: actorOf(OWNER) }

    const first = await useCase.execute(input)
    const again = await useCase.execute(input)

    expect(again.isRight()).toBe(true)
    expect(again.value).toEqual(first.value)
  })

  it('answers 400 when the parts do not match, and the upload stays open', async () => {
    const { storages, useCase } = setup()
    const pending = await seedPending(storages)

    const result = await useCase.execute({
      _id: pending.id,
      parts: [...PARTS, { partNumber: 2, eTag: 'etag-2' }],
      actor: actorOf(OWNER),
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FILE_UPLOAD_COMPLETE_ERROR',
    })
    expect((await storages.detail(pending.id))?.status).toBe(
      STORAGE_STATUS.PENDING,
    )
  })

  it('answers 413 over the cap and drops the file and the record', async () => {
    const { storages, storage, useCase } = setup(REPORTED_SIZE - 1)
    const pending = await seedPending(storages)
    await receiveUpload(storage, pending)

    const result = await useCase.execute({
      _id: pending.id,
      parts: PARTS,
      actor: actorOf(OWNER),
    })

    expect(result.value).toMatchObject({ status: 413, code: 'FILE_TOO_LARGE' })
    expect(await storages.detail(pending.id)).toBeNull()
    expect(storage.deleted).toEqual([pending.snapshot().filename])
  })

  it('answers 404 for another owner upload, which stays open', async () => {
    const { storages, useCase } = setup()
    const pending = await seedPending(storages)

    const result = await useCase.execute({
      _id: pending.id,
      parts: PARTS,
      actor: actorOf(STRANGER),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'FILE_UPLOAD_NOT_FOUND',
    })
    expect((await storages.detail(pending.id))?.status).toBe(
      STORAGE_STATUS.PENDING,
    )
  })

  it('answers 422 when the bytes do not match the extension, and drops them', async () => {
    const { storages, storage, useCase } = setup(1024, false)
    const pending = await seedPending(storages)
    await receiveUpload(storage, pending)

    const result = await useCase.execute({
      _id: pending.id,
      parts: PARTS,
      actor: actorOf(OWNER),
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'FILE_CONTENT_MISMATCH',
    })
    expect(await storages.detail(pending.id)).toBeNull()
    expect(storage.deleted).toEqual([pending.snapshot().filename])
  })

  it('answers 400 when the destination refuses to close, and the upload stays open', async () => {
    const { storages, useCase } = setup()
    const pending = await seedPending(storages)

    const result = await useCase.execute({
      _id: pending.id,
      parts: PARTS,
      actor: actorOf(OWNER),
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FILE_UPLOAD_COMPLETE_ERROR',
    })
    expect((await storages.detail(pending.id))?.status).toBe(
      STORAGE_STATUS.PENDING,
    )
  })
})
