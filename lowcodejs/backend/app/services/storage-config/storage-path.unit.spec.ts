/// <reference types="vite/client" />
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageConfigService from '#services/storage-config/storage-config.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The Storage key **is** the path on disk: `localFilePath` is the only point
 * where it becomes a file system path, and until here it went raw to
 * `writeFile`/`unlink`/`createReadStream`. A key with `..` -- or absolute --
 * wrote outside `_storage`, and `app/extensions/` is imported on the next boot.
 *
 * No method exercised here touches the database; the real graph comes from the same
 * production registry (`di-registry`).
 */
const service = fromContainer<StorageConfigContract>(StorageConfigService)

const root = join(process.cwd(), '_storage')

describe('StorageConfigService: path containment', () => {
  it('resolves the file inside _storage', () => {
    expect(service().localFilePath('acme/abc123.webp')).toBe(
      join(root, 'acme', 'abc123.webp'),
    )
  })

  it('refuses a key with traversal', () => {
    expect(() => service().localFilePath('../app/dist/index.js')).toThrow(
      /fora de _storage/,
    )
  })

  it('refuses traversal hidden in the middle of the key', () => {
    expect(() => service().localFilePath('acme/../../extensions/x.js')).toThrow(
      /fora de _storage/,
    )
  })

  it('refuses an absolute path', () => {
    // `join` glued the root in front; `resolve` discards the root and returns
    // `/etc/passwd`, which is exactly the case that needs to be refused.
    expect(() => service().localFilePath('/etc/passwd')).toThrow(
      /fora de _storage/,
    )
  })

  it('refuses the root itself', () => {
    expect(() => service().localFilePath('')).toThrow(/fora de _storage/)
  })

  it('resolves the parts directory inside _storage', () => {
    const uploadId = 'a'.repeat(32)

    expect(service().localUploadPath(uploadId)).toBe(
      join(root, '.uploads', uploadId),
    )
  })

  /**
   * The `uploadId` becomes a directory and arrives from the route parameter of the part
   * signed URL, so it is a path coming from outside as much as the key.
   */
  it('refuses an uploadId outside the format the driver emits', () => {
    expect(() => service().localUploadPath('../extensions')).toThrow(
      /uploadId inválido/,
    )
    expect(() => service().localUploadPath('nao-e-hex')).toThrow(
      /uploadId inválido/,
    )
    expect(() => service().localUploadPath('')).toThrow(/uploadId inválido/)
  })

  it('keeps the random key out of the client reach', async () => {
    const key = await TenantScope.runInInstallationScope(() =>
      service().buildKey({
        originalName: 'nota.txt',
        mimetype: 'text/plain',
        staticName: '../app/dist/index.js',
      }),
    )

    expect(key).not.toContain('..')
    // `backend.md` §5.4: the key is a server `randomUUID()`.
    expect(key).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.txt$/,
    )
  })
})
