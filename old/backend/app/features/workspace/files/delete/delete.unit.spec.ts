import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageFake } from '#services/storage/storage.fake'
import { actorOf } from '#tests/actor-fixtures'
import {
  OWNER,
  seedPending,
  seedUploaded,
  storageMocks,
} from '#tests/storage-fixtures'

import WorkspaceFileDeleteUseCase from './delete.use-case'

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly storage: StorageFake
  readonly useCase: WorkspaceFileDeleteUseCase
} {
  const storages = new StorageMemoryRepository()
  const storage = new StorageFake()
  return {
    storages,
    storage,
    useCase: configureServiceTest({
      service: WorkspaceFileDeleteUseCase,
      mocks: storageMocks({ storages, storage }),
    }),
  }
}

describe('files > delete', () => {
  it('aborts the multipart and removes the open upload', async () => {
    const { storages, storage, useCase } = setup()
    const pending = await seedPending(storages)

    const result = await useCase.execute({
      _id: pending.id,
      actor: actorOf(OWNER),
    })

    expect(result.isRight()).toBe(true)
    expect(await storages.detail(pending.id)).toBeNull()
    expect(storage.aborted).toEqual([
      {
        filename: pending.snapshot().filename,
        uploadId: pending.snapshot().uploadId,
      },
    ])
  })

  it('is idempotent: an upload already gone answers 204 again', async () => {
    const { storages, useCase } = setup()

    const result = await useCase.execute({
      _id: storages.nextId(),
      actor: actorOf(OWNER),
    })

    expect(result.isRight()).toBe(true)
  })

  it('answers 404 for a completed file, which stays', async () => {
    const { storages, storage, useCase } = setup()
    const done = await seedUploaded(storages)

    const result = await useCase.execute({ _id: done, actor: actorOf(OWNER) })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'FILE_UPLOAD_NOT_FOUND',
    })
    expect(await storages.detail(done)).not.toBeNull()
    expect(storage.aborted).toEqual([])
  })
})
