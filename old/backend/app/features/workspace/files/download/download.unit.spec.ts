import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { DOWNLOAD_URL_TTL_SECONDS } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import { actorOf } from '#tests/actor-fixtures'
import {
  ADMIN,
  OWNER,
  seedPending,
  seedUploaded,
  STRANGER,
  storageMocks,
} from '#tests/storage-fixtures'

import WorkspaceFileDownloadUseCase from './download.use-case'

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly storage: StorageFake
  readonly useCase: WorkspaceFileDownloadUseCase
} {
  const storages = new StorageMemoryRepository()
  const storage = new StorageFake()
  return {
    storages,
    storage,
    useCase: configureServiceTest({
      service: WorkspaceFileDownloadUseCase,
      mocks: storageMocks({ storages, storage }),
    }),
  }
}

describe('files > download', () => {
  it('signs the owner file by the driver it lives on', async () => {
    const { storages, storage, useCase } = setup()
    const id = await seedUploaded(storages)
    const file = await storages.detail(id)

    const result = await useCase.execute({
      _id: id,
      download: true,
      actor: actorOf(OWNER),
    })

    expect(result.value).toEqual({
      url: `get:${file?.filename}`,
      filename: file?.filename,
      originalName: 'contrato.pdf',
      mimetype: 'application/pdf',
      size: 100,
      expiresIn: DOWNLOAD_URL_TTL_SECONDS,
    })
    expect(storage.signed).toMatchObject([
      { download: true, location: file?.location },
    ])
  })

  it('a privileged reader downloads anyone file', async () => {
    const { storages, useCase } = setup()
    const id = await seedUploaded(storages)

    const result = await useCase.execute({
      _id: id,
      download: false,
      actor: actorOf(ADMIN),
    })

    expect(result.isRight()).toBe(true)
  })

  it('answers 404 for another owner file and for an open upload', async () => {
    const { storages, storage, useCase } = setup()
    const id = await seedUploaded(storages)
    const pending = await seedPending(storages)

    const foreign = await useCase.execute({
      _id: id,
      download: false,
      actor: actorOf(STRANGER),
    })
    const open = await useCase.execute({
      _id: pending.id,
      download: false,
      actor: actorOf(OWNER),
    })

    expect(foreign.value).toMatchObject({ status: 404, code: 'FILE_NOT_FOUND' })
    expect(open.value).toMatchObject({ status: 404, code: 'FILE_NOT_FOUND' })
    expect(storage.signed).toEqual([])
  })
})
