import { S3Client } from '@aws-sdk/client-s3'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import S3StorageService from '#services/storage/internal/s3-storage/s3-storage.service'
import type { DispositionMode } from '#services/storage-config/storage-config.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageConfigService from '#services/storage-config/storage-config.service'
import { fromContainer, provide } from '#tests/di-fixtures'

/**
 * The S3 driver signed every download as `inline` unless `download` was set,
 * without looking at the type: an `.svg` or `.html` sent by a user ran on the
 * bucket origin. The disposition must follow the same allowlist as the local
 * driver, through the one `resolveDisposition` both use.
 */
describe('storage S3 > presigned download disposition', () => {
  // The real rule, so a copy of it inside the driver is what the spec catches.
  const config = fromContainer<StorageConfigContract>(StorageConfigService)

  // Presigning is local: the client never reaches the endpoint.
  const client = new S3Client({
    region: 'us-east-1',
    endpoint: 'http://127.0.0.1:9100',
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test-secret' },
  })

  const driver = (): S3StorageService =>
    configureServiceTest({
      service: S3StorageService,
      mocks: [
        provide(StorageConfigContract, {
          s3Client: async (): Promise<S3Client> => client,
          bucket: async (): Promise<string> => 'arquivos',
          stableSigningDate: (): Date => new Date('2026-10-16T00:00:00Z'),
          resolveDisposition: (
            wantsInline: boolean,
            mimetype: string | null | undefined,
          ): DispositionMode =>
            config().resolveDisposition(wantsInline, mimetype),
          contentDisposition: (
            mode: DispositionMode,
            originalName: string,
          ): string => config().contentDisposition(mode, originalName),
        }),
      ],
    })

  const dispositionOf = async (input: {
    mimetype: string
    originalName: string
    download?: boolean
  }): Promise<string | null> => {
    const url = await driver().generatePresignedDownloadUrl({
      filename: 'a/arquivo',
      expiresIn: 60,
      ...input,
    })
    return new URL(url).searchParams.get('response-content-disposition')
  }

  it('signs an allowed image as inline', async () => {
    expect(
      await dispositionOf({ mimetype: 'image/png', originalName: 'foto.png' }),
    ).toMatch(/^inline;/)
  })

  it.each([
    ['image/svg+xml', 'logo.svg'],
    ['text/html', 'pagina.html'],
  ])(
    'signs %s as attachment even when shown inline',
    async (mimetype, name) => {
      expect(await dispositionOf({ mimetype, originalName: name })).toMatch(
        /^attachment;/,
      )
    },
  )

  it('signs a download as attachment even for an allowed type', async () => {
    expect(
      await dispositionOf({
        mimetype: 'image/png',
        originalName: 'foto.png',
        download: true,
      }),
    ).toMatch(/^attachment;/)
  })
})
