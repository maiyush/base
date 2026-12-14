import type { Actor } from '@lowcodejs/shared'
import {
  STORAGE_LOCATION,
  STORAGE_OPTIMIZATION,
  STORAGE_STATUS,
} from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import SettingService from '#services/setting/setting.service'
import { DEFAULT_PART_SIZE } from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { OWNER, storageMocks } from '#tests/storage-fixtures'

import WorkspaceFileCreateUseCase from './create.use-case'

const LIMIT = 1024
const FAR_FUTURE = new Date(Date.UTC(2100, 0, 1))

function setup(): {
  readonly storages: StorageMemoryRepository
  readonly useCase: WorkspaceFileCreateUseCase
} {
  const storages = new StorageMemoryRepository()
  return {
    storages,
    useCase: configureServiceTest({
      service: WorkspaceFileCreateUseCase,
      mocks: [
        ...storageMocks({ storages }),
        provide(StorageConfigContract, {
          safeExtension: (name: string): string => name.split('.').at(-1) ?? '',
          maxUploadSize: async (): Promise<number> => LIMIT,
          buildKey: (input: { originalName: string }): string =>
            'acme/'.concat(input.originalName),
          driver: async (): Promise<string> => STORAGE_LOCATION.LOCAL,
          isOptimizableImage: (mimetype: string): boolean =>
            mimetype === 'image/png',
        }),
        provide(SettingService, {
          current: async (): Promise<object> => ({ FILE_UPLOAD_ACCEPTED: '' }),
        }),
        // Nobody here may write a brand file.
        provide(UserRepository, {
          findActiveView: async (): Promise<object> => ({ _id: OWNER }),
        }),
      ],
    }),
  }
}

function payload(
  overrides: Partial<{ fileName: string; mimeType: string; size: number }> = {},
): {
  fileName: string
  mimeType: string
  size: number
  actor: Actor
} {
  return {
    fileName: 'contrato.pdf',
    mimeType: 'application/pdf',
    size: 100,
    actor: actorOf(OWNER),
    ...overrides,
  }
}

describe('files > create', () => {
  it('opens a PENDING record of the actor before the bytes', async () => {
    const { storages, useCase } = setup()

    const result = await useCase.execute(payload())

    if (result.isLeft()) throw new Error(result.value.code)
    expect(await storages.detail(result.value.file._id)).toEqual(
      result.value.file,
    )
    expect(result.value).toMatchObject({
      uploadId: 'upload-1',
      partSize: DEFAULT_PART_SIZE,
      partCount: 1,
      parts: [{ partNumber: 1, url: 'put:1' }],
      file: {
        filename: 'acme/contrato.pdf',
        originalName: 'contrato.pdf',
        size: 100,
        status: STORAGE_STATUS.PENDING,
        uploadId: 'upload-1',
        optimization: STORAGE_OPTIMIZATION.SKIPPED,
        owner: OWNER,
      },
    })
  })

  it('an optimizable image is born with the conversion PENDING', async () => {
    const { useCase } = setup()

    const result = await useCase.execute(
      payload({ fileName: 'foto.png', mimeType: 'image/png' }),
    )

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.file.optimization).toBe(STORAGE_OPTIMIZATION.PENDING)
  })

  it('answers 422 over the size cap and stores nothing', async () => {
    const { storages, useCase } = setup()

    const result = await useCase.execute(payload({ size: LIMIT + 1 }))

    expect(result.value).toMatchObject({ status: 422, code: 'FILE_TOO_LARGE' })
    expect(await storages.listPendingCreatedBefore(FAR_FUTURE)).toEqual([])
  })
})
