/// <reference types="vite/client" />
import { rm } from 'node:fs/promises'
import { Readable } from 'node:stream'

import { afterEach, describe, expect, it } from 'vitest'

import type { LocalStorageContract } from '#services/storage/internal/local-storage/local-storage.contract'
import LocalStorageService from '#services/storage/internal/local-storage/local-storage.service'
import type { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageConfigService from '#services/storage-config/storage-config.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The signed URL of a part is valid for 12h and does not say **how much** may arrive on it.
 * The write went straight to disk without counting any byte and without spending the URL:
 * a 15 GiB `PUT` on an 8 MiB part was accepted, and could be repeated.
 *
 * It touches the filesystem (`_storage/.uploads/`), never the database.
 */
// The real graph, through the same production registry (`di-registry`).
const config = fromContainer<StorageConfigContract>(StorageConfigService)
const storage = fromContainer<LocalStorageContract>(LocalStorageService)

const uploads: string[] = []

async function openUpload(): Promise<string> {
  const { uploadId } = await storage().initiateMultipartUpload({
    filename: 'nota.txt',
    mimetype: 'text/plain',
    partCount: 1,
  })

  if (uploadId === null) throw new Error('driver local sempre abre upload')
  uploads.push(uploadId)
  return uploadId
}

/** A stream of `chunks` 1 MiB pieces, without materializing everything at once. */
function oversized(chunks: number): Readable {
  return Readable.from(
    (function* generate(): Generator<Buffer> {
      for (let index = 0; index < chunks; index += 1) {
        yield Buffer.alloc(1024 * 1024)
      }
    })(),
  )
}

afterEach(async () => {
  for (const uploadId of uploads.splice(0)) {
    await rm(config().localUploadPath(uploadId), {
      recursive: true,
      force: true,
    })
  }
})

describe('LocalStorageService: part reception', () => {
  it('writes the part within the cap', async () => {
    const uploadId = await openUpload()

    const part = await storage().receiveUploadPart({
      uploadId,
      partNumber: 1,
      body: Readable.from([Buffer.from('conteudo')]),
    })

    expect(part.partNumber).toBe(1)
    expect(part.size).toBe(8)
  })

  it('refuses a part above the byte cap', async () => {
    const uploadId = await openUpload()

    // 9 MiB on a part sliced at 8 MiB.
    await expect(
      storage().receiveUploadPart({
        uploadId,
        partNumber: 1,
        body: oversized(9),
      }),
    ).rejects.toThrow(/excede/)

    // Nothing is left taking disk space, not even with the provisional name.
    expect(
      await storage().listParts({ filename: 'nota.txt', uploadId }),
    ).toEqual([])
  })

  it('refuses resending an already received part', async () => {
    const uploadId = await openUpload()

    await storage().receiveUploadPart({
      uploadId,
      partNumber: 1,
      body: Readable.from([Buffer.from('primeiro')]),
    })

    await expect(
      storage().receiveUploadPart({
        uploadId,
        partNumber: 1,
        body: Readable.from([Buffer.from('segundo')]),
      }),
    ).rejects.toThrow(/já recebida/)
  })

  it('leaves the refused part out of the upload, without locking the next one', async () => {
    const uploadId = await openUpload()

    await expect(
      storage().receiveUploadPart({
        uploadId,
        partNumber: 1,
        body: oversized(9),
      }),
    ).rejects.toThrow(/excede/)

    // The refused attempt does not spend the part: the client resends with the right
    // size and the upload goes on.
    const part = await storage().receiveUploadPart({
      uploadId,
      partNumber: 1,
      body: Readable.from([Buffer.from('agora vai')]),
    })

    expect(part.size).toBe(9)
  })
})
