import { S3Client } from '@aws-sdk/client-s3'
import type { Setting } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it, vi } from 'vitest'

import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import SettingService from '#services/setting/setting.service'
import SlugService from '#services/slug/slug.service'
import S3StorageService from '#services/storage/internal/s3-storage/s3-storage.service'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageConfigService from '#services/storage-config/storage-config.service'
import { provide } from '#tests/di-fixtures'
import { provideOutbound } from '#tests/outbound-fixtures'

/**
 * The S3 driver checked the bucket (HeadBucket) on every write, tried to create the
 * bucket when the check failed for any reason -- including 403 --
 * and the client of a swapped credential was never destroyed.
 */

function s3Error(name: string, httpStatusCode: number): Error {
  const error = new Error(name)
  error.name = name
  Reflect.set(error, '$metadata', { httpStatusCode })
  return error
}

function driver(send: (command: object) => Promise<unknown>): S3StorageService {
  return configureServiceTest({
    service: S3StorageService,
    mocks: [
      provide(StorageConfigContract, {
        s3Client: async (): Promise<object> => ({ send }),
        bucket: async (): Promise<string> => 'arquivos',
        endpoint: async (): Promise<string> => 'https://s3.exemplo',
        clientFingerprint: async (): Promise<string> => 'fp1',
      }),
    ],
  })
}

function commandName(command: object): string {
  return command.constructor.name
}

describe('storage S3 > bucket pronto', () => {
  it('checks the bucket once per process, not on every write', async () => {
    const sent: Array<string> = []
    const s3 = driver(async (command) => {
      sent.push(commandName(command))
      return {}
    })

    await s3.ensureReady()
    await s3.ensureReady()

    expect(sent.filter((name) => name === 'HeadBucketCommand')).toHaveLength(1)
  })

  it('403 on HeadBucket does not try to create the bucket', async () => {
    const sent: Array<string> = []
    const s3 = driver(async (command) => {
      sent.push(commandName(command))
      if (commandName(command) === 'HeadBucketCommand')
        throw s3Error('Forbidden', 403)
      return {}
    })

    await expect(s3.ensureReady()).rejects.toThrow('Forbidden')
    expect(sent).not.toContain('CreateBucketCommand')
  })

  it('404 on HeadBucket creates the bucket', async () => {
    const sent: Array<string> = []
    const s3 = driver(async (command) => {
      sent.push(commandName(command))
      if (commandName(command) === 'HeadBucketCommand')
        throw s3Error('NotFound', 404)
      return {}
    })

    await s3.ensureReady()
    expect(sent).toContain('CreateBucketCommand')
  })
})

/** Partial Setting double: the S3 client only reads the storage keys. */
function settingWith(accessKey: string): Record<string, string | null> {
  return {
    workspace: null,
    STORAGE_ENDPOINT: null,
    STORAGE_ACCESS_KEY: accessKey,
    STORAGE_SECRET_KEY: 'segredo',
    STORAGE_REGION: 'us-east-1',
  }
}

describe('S3 storage > client of the swapped credential', () => {
  it('trocar a credencial destroi o cliente anterior', async () => {
    let accessKey = 'chave-1'
    const config = configureServiceTest({
      service: StorageConfigService,
      mocks: [
        provide(SlugService, {}),
        provide(SettingService, {
          current: async (): Promise<Partial<Setting>> =>
            settingWith(accessKey),
        }),
        provideOutbound(),
        // Frozen clock (`domain.md` §10); the case does not depend on the instant.
        provide(
          DateContract,
          new DateFake(new Date('2026-01-15T12:00:00.000Z')),
        ),
      ],
    })
    const destroy = vi.spyOn(S3Client.prototype, 'destroy')

    const first = await config.s3Client()
    accessKey = 'chave-2'
    const second = await config.s3Client()

    expect(second).not.toBe(first)
    expect(destroy).toHaveBeenCalledTimes(1)
    destroy.mockRestore()
  })
})
