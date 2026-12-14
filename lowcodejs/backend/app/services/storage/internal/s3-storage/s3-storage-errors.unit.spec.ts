import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import S3StorageService from '#services/storage/internal/s3-storage/s3-storage.service'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { provide } from '#tests/di-fixtures'

/**
 * `delete`, `exists` and the single-part listing turned every S3 failure
 * (credential, network, throttling) into `false` or `[]`: a delete that never
 * happened looked done, and an object that exists looked missing. Only the
 * 404 is the fact "not there"; anything else reaches the caller.
 */
function s3Error(name: string, httpStatusCode: number): Error {
  const error = new Error(name)
  error.name = name
  Reflect.set(error, '$metadata', { httpStatusCode })
  return error
}

function driver(failure: Error): S3StorageService {
  return configureServiceTest({
    service: S3StorageService,
    mocks: [
      provide(StorageConfigContract, {
        s3Client: async (): Promise<object> => ({
          send: async (): Promise<never> => {
            throw failure
          },
        }),
        bucket: async (): Promise<string> => 'arquivos',
      }),
    ],
  })
}

describe('storage S3 > failures are not swallowed', () => {
  it('delete rejects when S3 refuses', async () => {
    await expect(
      driver(s3Error('AccessDenied', 403)).delete('a.txt'),
    ).rejects.toThrow('AccessDenied')
  })

  it('exists is false only for a 404', async () => {
    await expect(
      driver(s3Error('NotFound', 404)).exists('a.txt'),
    ).resolves.toBe(false)
    await expect(
      driver(s3Error('AccessDenied', 403)).exists('a.txt'),
    ).rejects.toThrow('AccessDenied')
  })

  it('single-part listing is empty only for a 404', async () => {
    const ref = { filename: 'a.txt', uploadId: null }
    await expect(
      driver(s3Error('NotFound', 404)).listParts(ref),
    ).resolves.toEqual([])
    await expect(
      driver(s3Error('SlowDown', 503)).listParts(ref),
    ).rejects.toThrow('SlowDown')
  })
})
