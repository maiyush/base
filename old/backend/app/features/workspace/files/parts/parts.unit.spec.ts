import { Readable } from 'node:stream'

import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { DEFAULT_PART_SIZE } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import { actorOf } from '#tests/actor-fixtures'
import {
  OWNER,
  seedPending,
  STRANGER,
  storageMocks,
} from '#tests/storage-fixtures'

import WorkspaceFilePartsUseCase from './parts.use-case'

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly storage: StorageFake
  readonly useCase: WorkspaceFilePartsUseCase
} {
  const storages = new StorageMemoryRepository()
  const storage = new StorageFake()
  return {
    storages,
    storage,
    useCase: configureServiceTest({
      service: WorkspaceFilePartsUseCase,
      mocks: storageMocks({ storages, storage }),
    }),
  }
}

describe('files > parts', () => {
  it('signs only the parts the destination does not have yet', async () => {
    const { storages, storage, useCase } = setup()
    const pending = await seedPending(storages, {
      size: DEFAULT_PART_SIZE * 2 + 1,
    })
    await storage.receiveUploadPart({
      uploadId: pending.snapshot().uploadId ?? '',
      partNumber: 2,
      body: Readable.from([Buffer.from('x')]),
    })

    const result = await useCase.execute({
      _id: pending.id,
      actor: actorOf(OWNER),
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toMatchObject({
      uploadId: pending.snapshot().uploadId,
      partSize: DEFAULT_PART_SIZE,
      partCount: 3,
      uploaded: [{ partNumber: 2, eTag: 'etag-2', size: 1 }],
    })
    expect(result.value.parts.map((part) => part.partNumber)).toEqual([1, 3])
  })

  it('answers 404 for another owner upload', async () => {
    const { storages, useCase } = setup()
    const pending = await seedPending(storages)

    const result = await useCase.execute({
      _id: pending.id,
      actor: actorOf(STRANGER),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'FILE_UPLOAD_NOT_FOUND',
    })
  })
})
