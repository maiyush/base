import { Readable } from 'node:stream'

import { STORAGE_OPTIMIZATION } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { StorageContract } from './storage.contract'
import { StorageFake } from './storage.fake'

function part(text: string): Readable {
  return Readable.from([Buffer.from(text)])
}

describe('StorageFake', () => {
  it('honors the contract: it is a StorageContract', () => {
    expect(new StorageFake()).toBeInstanceOf(StorageContract)
  })

  it('reassembles the multipart with the received parts, in the declared order', async () => {
    const storage = new StorageFake()
    const { uploadId } = await storage.initiateMultipartUpload()
    if (!uploadId) throw new Error('uploadId')
    await storage.receiveUploadPart({
      uploadId,
      partNumber: 2,
      body: part('B'),
    })
    await storage.receiveUploadPart({
      uploadId,
      partNumber: 1,
      body: part('A'),
    })

    expect(await storage.listParts({ filename: 'f', uploadId })).toEqual([
      { partNumber: 1, eTag: 'etag-1', size: 1 },
      { partNumber: 2, eTag: 'etag-2', size: 1 },
    ])

    const { size } = await storage.completeMultipartUpload({
      filename: 'f',
      uploadId,
      parts: [
        { partNumber: 1, eTag: 'etag-1' },
        { partNumber: 2, eTag: 'etag-2' },
      ],
    })

    expect(size).toBe(2)
    expect((await storage.readHead('f', 8)).toString()).toBe('AB')
    expect(await storage.listParts({ filename: 'f', uploadId })).toEqual([])
  })

  it('refuses to close with a part the target did not receive, like S3', async () => {
    const storage = new StorageFake()

    await expect(
      storage.completeMultipartUpload({
        filename: 'f',
        uploadId: 'upload-x',
        parts: [{ partNumber: 1, eTag: 'etag-1' }],
      }),
    ).rejects.toThrow()
    expect(await storage.exists('f')).toBe(false)
  })

  it('keeps what was deleted, aborted and signed', async () => {
    const storage = new StorageFake()
    await storage.writeRaw('f', Buffer.from('x'), 'text/plain')

    await storage.delete('f')
    await storage.abortMultipartUpload({ filename: 'g', uploadId: 'u' })
    const url = await storage.generatePresignedDownloadUrl({
      filename: 'h',
      expiresIn: 60,
    })

    expect(await storage.exists('f')).toBe(false)
    expect(storage.deleted).toEqual(['f'])
    expect(storage.aborted).toEqual([{ filename: 'g', uploadId: 'u' }])
    expect(url).toBe('get:h')
    expect(storage.signed).toEqual([{ filename: 'h', expiresIn: 60 }])
  })

  it('saveBuffer returns an id that readBuffer reads and destroyBuffer deletes', async () => {
    const storage = new StorageFake()

    const id = await storage.saveBuffer({
      buffer: Buffer.from('planilha'),
      originalName: 'a.csv',
      mimetype: 'text/csv',
      ownerId: 'owner',
      optimization: STORAGE_OPTIMIZATION.SKIPPED,
    })

    expect((await storage.readBuffer(id))?.toString()).toBe('planilha')
    await storage.destroyBuffer(id)
    expect(await storage.readBuffer(id)).toBeNull()
  })

  it('reads as a stream what was written as a stream', async () => {
    const storage = new StorageFake()

    await storage.writeStream('f', part('conteudo'), 'text/plain')

    expect(
      (await storage.readFileBuffer(storage.forDriver(), 'f')).toString(),
    ).toBe('conteudo')
    await expect(storage.read('nada')).rejects.toThrow()
  })
})
