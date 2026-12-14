import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { configureServiceTest } from 'fastify-decorators/testing'
import { afterEach, describe, expect, it } from 'vitest'

import LocalStorageService from '#services/storage/internal/local-storage/local-storage.service'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { provide } from '#tests/di-fixtures'

/**
 * `delete` logged any failure and answered `false`. A file already gone is
 * the fact "deleted" (same answer as S3); any other failure reaches the
 * caller instead of looking like a deletion.
 */
const roots: string[] = []

async function driver(): Promise<{ local: LocalStorageService; root: string }> {
  const root = await mkdtemp(join(tmpdir(), 'local-storage-delete-'))
  roots.push(root)
  const local = configureServiceTest({
    service: LocalStorageService,
    mocks: [
      provide(StorageConfigContract, {
        localPath: (): string => root,
        localFilePath: (filename: string): string => join(root, filename),
      }),
    ],
  })
  return { local, root }
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    await rm(root, { recursive: true, force: true })
  }
})

describe('storage local > delete', () => {
  it('removes the file', async () => {
    const { local, root } = await driver()
    await writeFile(join(root, 'a.txt'), 'x')
    await local.delete('a.txt')
    await expect(local.exists('a.txt')).resolves.toBe(false)
  })

  it('a file already gone resolves', async () => {
    const { local } = await driver()
    await expect(local.delete('missing.txt')).resolves.toBeUndefined()
  })

  it('any other failure rejects', async () => {
    const { local, root } = await driver()
    await mkdir(join(root, 'folder'))
    await expect(local.delete('folder')).rejects.toThrow()
  })
})
