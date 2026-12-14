import { Readable } from 'node:stream'

import { STORAGE_LOCATION, STORAGE_OPTIMIZATION } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { RedisContract } from '#services/redis/redis.contract'
import { StorageContract } from '#services/storage/storage.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import SharpFileProcessingService from '#services/storage-optimization-worker/internal/file-processing/file-processing.service'
import StorageOptimizationWorkerService from '#services/storage-optimization-worker/storage-optimization-worker.service'
import { provide } from '#tests/di-fixtures'

/**
 * The webp conversion runs in a job after the upload, and read/wrote through the
 * current driver: switching the driver in the middle made the job look for the file
 * where it was not yet.
 */

describe('storage > optimization through the file driver', () => {
  it('reads and writes through the `location` driver, not the current one', async () => {
    const used: Array<string> = []

    function driverFor(location: string): object {
      return {
        read: async (): Promise<object> => {
          used.push(location.concat(':read'))
          return { stream: Readable.from([Buffer.from('png')]) }
        },
        writeRaw: async (): Promise<object> => {
          used.push(location.concat(':write'))
          return { size: 3 }
        },
      }
    }

    const storages = new StorageMemoryRepository()
    const id = await storages.recordStored({
      filename: 'foto.webp',
      mimetype: 'image/png',
      originalName: 'foto.png',
      size: 3,
      location: STORAGE_LOCATION.LOCAL,
      partSize: null,
      optimization: STORAGE_OPTIMIZATION.PENDING,
      owner: null,
    })

    const worker = configureServiceTest({
      service: StorageOptimizationWorkerService,
      mocks: [
        provide(RedisContract, {}),
        provide(StorageContract, {
          forDriver: (location: string): object => driverFor(location),
          readFileBuffer: async (driver: {
            read: () => Promise<object>
          }): Promise<Buffer> => {
            await driver.read()
            return Buffer.from('png')
          },
          // The current one is S3; if the job uses the shortcut, the spec notices.
          read: async (): Promise<never> => {
            throw new Error('leu pelo driver corrente')
          },
          writeRaw: async (): Promise<never> => {
            throw new Error('gravou pelo driver corrente')
          },
        }),
        provide(StorageMetaCacheService, {
          invalidate: (): void => undefined,
        }),
        provide(SharpFileProcessingService, {
          optimize: async (): Promise<Buffer> => Buffer.from('webp'),
        }),
        provide(StorageRepository, storages),
      ],
    })

    // Private method: the spec proves the chosen driver, which is the fix.
    await worker['optimize'](id)

    expect(used).toEqual(['local:read', 'local:write'])
    expect(await storages.detail(id)).toMatchObject({
      mimetype: 'image/webp',
      optimization: STORAGE_OPTIMIZATION.DONE,
      size: 3,
    })
  })
})
