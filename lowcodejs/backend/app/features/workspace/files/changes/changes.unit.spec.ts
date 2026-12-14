import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import {
  ADMIN,
  OWNER,
  seedPending,
  seedUploaded,
  STRANGER,
  storageMocks,
} from '#tests/storage-fixtures'

import WorkspaceFileChangesUseCase from './changes.use-case'

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly useCase: WorkspaceFileChangesUseCase
} {
  const storages = new StorageMemoryRepository()
  return {
    storages,
    useCase: configureServiceTest({
      service: WorkspaceFileChangesUseCase,
      mocks: storageMocks({ storages }),
    }),
  }
}

describe('files > changes', () => {
  it('feeds the actor own changes, open uploads left out', async () => {
    const { storages, useCase } = setup()
    await seedPending(storages)
    const mine = await seedUploaded(storages, OWNER)
    await seedUploaded(storages, STRANGER)

    const result = await useCase.execute({ perPage: 10, actor: actorOf(OWNER) })

    if (result.isLeft()) throw new Error(result.value.code)
    const file = await storages.detail(mine)
    expect(result.value).toEqual({
      data: [{ ...file, downloadUrl: `get:${file?.filename}`, deleted: false }],
      since: file?.updatedAt?.toISOString(),
      hasMore: false,
    })
  })

  it('a privileged reader pages through everyone, with the next mark', async () => {
    const { storages, useCase } = setup()
    const first = await seedUploaded(storages, OWNER)
    await seedUploaded(storages, STRANGER)

    const result = await useCase.execute({ perPage: 1, actor: actorOf(ADMIN) })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((item) => item._id)).toEqual([first])
    expect(result.value.hasMore).toBe(true)
  })

  it('a trashed file is a change without a download URL', async () => {
    const { storages, useCase } = setup()
    const id = await seedUploaded(storages, OWNER)
    storages.trash(id)

    const result = await useCase.execute({ perPage: 10, actor: actorOf(OWNER) })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data).toMatchObject([
      { _id: id, deleted: true, downloadUrl: null },
    ])
  })
})
