import { Readable } from 'node:stream'

import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageContract } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { provide } from '#tests/di-fixtures'

import WorkspaceFileReceivePartUseCase from './receive-part.use-case'

function setup(signed = true): {
  readonly storage: StorageFake
  readonly useCase: WorkspaceFileReceivePartUseCase
} {
  const storage = new StorageFake()
  return {
    storage,
    useCase: configureServiceTest({
      service: WorkspaceFileReceivePartUseCase,
      mocks: [
        provide(StorageContract, storage),
        provide(StorageConfigContract, {
          verifySignedUrl: (): boolean => signed,
        }),
      ],
    }),
  }
}

function payload(
  overrides: Partial<{
    readonly body: Readable
    readonly contentLength: string | undefined
    readonly size: string | undefined
  }> = {},
): Parameters<WorkspaceFileReceivePartUseCase['execute']>[0] {
  let contentLength: string | undefined = '4'
  if ('contentLength' in overrides) contentLength = overrides.contentLength
  let size: string | undefined = '4'
  if ('size' in overrides) size = overrides.size
  return {
    locale: 'pt-BR',
    uploadId: 'upload-1',
    partNumber: 1,
    body: overrides.body ?? Readable.from([Buffer.from('abcd')]),
    path: '/storage/upload/upload-1/1',
    contentLength,
    query: { size },
  }
}

describe('files > receive-part', () => {
  it('stores the part the signed URL allows and answers its eTag', async () => {
    const { storage, useCase } = setup()

    const result = await useCase.execute(payload())

    expect(result.value).toEqual({ partNumber: 1, eTag: 'etag-1', size: 4 })
    expect(
      await storage.listParts({ filename: 'f', uploadId: 'upload-1' }),
    ).toEqual([{ partNumber: 1, eTag: 'etag-1', size: 4 }])
  })

  it('answers 403 for a URL whose signature does not hold', async () => {
    const { storage, useCase } = setup(false)

    const result = await useCase.execute(payload())

    expect(result.value).toMatchObject({
      status: 403,
      code: 'FILE_UPLOAD_URL_INVALID',
    })
    expect(storage.uploads.size).toBe(0)
  })

  it('answers 403 when the body size differs from the signed one', async () => {
    const { storage, useCase } = setup()

    const result = await useCase.execute(payload({ contentLength: '5' }))

    expect(result.value).toMatchObject({
      status: 403,
      code: 'FILE_UPLOAD_URL_INVALID',
    })
    expect(storage.uploads.size).toBe(0)
  })

  it('answers 403 for a chunked body, with no length to check', async () => {
    const { useCase } = setup()

    const result = await useCase.execute(
      payload({ contentLength: undefined, size: undefined }),
    )

    expect(result.value).toMatchObject({
      status: 403,
      code: 'FILE_UPLOAD_URL_INVALID',
    })
  })

  it('answers 400 when the part cannot be written', async () => {
    const { storage, useCase } = setup()
    const broken = new Readable({
      read(): void {
        this.destroy(new Error('connection reset'))
      },
    })

    const result = await useCase.execute(payload({ body: broken }))

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FILE_UPLOAD_PART_ERROR',
    })
    expect(storage.uploads.size).toBe(0)
  })
})
