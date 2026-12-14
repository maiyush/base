import { STORAGE_LOCATION } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { LocalStorageContract } from '#services/storage/internal/local-storage/local-storage.contract'
import { S3StorageContract } from '#services/storage/internal/s3-storage/s3-storage.contract'
import type { StoragePresignedDownloadInput } from '#services/storage/storage.contract'
import StorageService from '#services/storage/storage.service'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import { provide } from '#tests/di-fixtures'

/**
 * The download URLs were always signed by the current driver. After
 * switching local -> S3, the file the migration had not copied yet got a bucket
 * URL, which answered 404.
 */

function signer(tag: string): object {
  const sign = (input: StoragePresignedDownloadInput): string =>
    tag.concat(':', input.filename)
  return {
    generatePresignedDownloadUrl: async (
      input: StoragePresignedDownloadInput,
    ): Promise<string> => sign(input),
    generatePresignedDownloadUrls: async (
      inputs: Array<StoragePresignedDownloadInput>,
    ): Promise<Array<string>> => inputs.map(sign),
  }
}

function service(): StorageService {
  return configureServiceTest({
    service: StorageService,
    mocks: [
      provide(LocalStorageContract, signer('local')),
      provide(S3StorageContract, signer('s3')),
      provide(StorageConfigContract, {
        driver: async (): Promise<string> => STORAGE_LOCATION.S3,
      }),
      provide(StorageMetaCacheService, {}),
      provide(StorageRepository, new StorageMemoryRepository()),
    ],
  })
}

describe('storage > URL signed by the file driver', () => {
  it('a still-local file is signed by local, even with S3 current', async () => {
    const url = await service().generatePresignedDownloadUrl({
      filename: 'a.pdf',
      expiresIn: 60,
      location: STORAGE_LOCATION.LOCAL,
    })

    expect(url).toBe('local:a.pdf')
  })

  it('a mixed batch comes out in input order, each one through its driver', async () => {
    const urls = await service().generatePresignedDownloadUrls([
      { filename: 'a', expiresIn: 60, location: STORAGE_LOCATION.S3 },
      { filename: 'b', expiresIn: 60, location: STORAGE_LOCATION.LOCAL },
      { filename: 'c', expiresIn: 60 },
    ])

    expect(urls).toEqual(['s3:a', 'local:b', 's3:c'])
  })
})
