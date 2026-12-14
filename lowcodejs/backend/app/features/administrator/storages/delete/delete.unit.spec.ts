import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageFake } from '#services/storage/storage.fake'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import StorageReferenceService from '#services/storage-reference/storage-reference.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  ADMIN,
  OWNER,
  seedUploaded,
  STRANGER,
  storageMocks,
} from '#tests/storage-fixtures'

import AdministratorStorageDeleteUseCase from './delete.use-case'

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly storage: StorageFake
  readonly invalidated: string[]
  /** The files a row points to. */
  readonly referenced: Set<string>
  readonly useCase: AdministratorStorageDeleteUseCase
} {
  const storages = new StorageMemoryRepository()
  const storage = new StorageFake()
  const invalidated: string[] = []
  const referenced = new Set<string>()
  return {
    storages,
    storage,
    invalidated,
    referenced,
    useCase: configureServiceTest({
      service: AdministratorStorageDeleteUseCase,
      mocks: [
        ...storageMocks({ storages, storage }),
        provide(StorageMetaCacheService, {
          invalidate: (filename: string): void => {
            invalidated.push(filename)
          },
        }),
        provide(StorageReferenceService, {
          isReferencedByRow: async (id: string): Promise<boolean> =>
            referenced.has(id),
        }),
      ],
    }),
  }
}

describe('storages > delete', () => {
  it('the owner deletes the bytes and the record', async () => {
    const { storages, storage, invalidated, useCase } = setup()
    const id = await seedUploaded(storages)
    const filename = (await storages.detail(id))?.filename

    const result = await useCase.execute({ _id: id, actor: actorOf(OWNER) })

    expect(result.isRight()).toBe(true)
    expect(await storages.detail(id)).toBeNull()
    expect(storage.deleted).toEqual([filename])
    expect(invalidated).toEqual([filename])
  })

  it('a privileged actor deletes anyone file', async () => {
    const { storages, useCase } = setup()
    const id = await seedUploaded(storages)

    const result = await useCase.execute({ _id: id, actor: actorOf(ADMIN) })

    expect(result.isRight()).toBe(true)
    expect(await storages.detail(id)).toBeNull()
  })

  it('answers 404 for another owner file, which stays', async () => {
    const { storages, storage, useCase } = setup()
    const id = await seedUploaded(storages)

    const result = await useCase.execute({ _id: id, actor: actorOf(STRANGER) })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'STORAGE_NOT_FOUND',
    })
    expect(await storages.detail(id)).not.toBeNull()
    expect(storage.deleted).toEqual([])
  })

  it('answers 409 for a file a row points to, which stays', async () => {
    const { storages, referenced, useCase } = setup()
    const id = await seedUploaded(storages)
    referenced.add(id)

    const result = await useCase.execute({ _id: id, actor: actorOf(OWNER) })

    expect(result.value).toMatchObject({ status: 409, code: 'STORAGE_IN_USE' })
    expect(await storages.detail(id)).not.toBeNull()
  })
})
