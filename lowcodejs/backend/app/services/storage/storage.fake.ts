import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'

import type {
  StorageCompleteMultipartInput,
  StorageDriverContract,
  StorageMultipartRef,
  StoragePart,
  StoragePartPlan,
  StoragePresignedDownloadInput,
  StoragePresignedPart,
  StoragePresignedUploadInput,
  StorageReadResponse,
  StorageReceivePartInput,
  StorageSaveBufferInput,
  StorageWriteRawResponse,
} from './storage.contract'
import { StorageContract } from './storage.contract'

type StoredObject = { readonly body: Buffer; readonly mimetype: string }

/**
 * In-memory storage for unit specs (`backend.md` §1.1, `domain.md` §10): the
 * bytes live in `objects`, the open multiparts in `uploads`, and what the
 * destination was asked to drop or sign stays in `deleted`, `aborted` and
 * `signed`, so a use-case spec reads the state instead of mocking a driver.
 * One destination answers for every driver (`forDriver` is itself).
 */
export class StorageFake extends StorageContract {
  readonly objects = new Map<string, StoredObject>()
  readonly uploads = new Map<string, Map<number, Buffer>>()
  readonly deleted: string[] = []
  readonly aborted: StorageMultipartRef[] = []
  readonly signed: StoragePresignedDownloadInput[] = []
  /** `saveBuffer` ids and the object each one names. */
  private readonly documents = new Map<string, string>()
  private sequence = 0

  forDriver(): StorageDriverContract {
    return this
  }

  partCount(size: number, partSize: number): number {
    return Math.max(1, Math.ceil(size / partSize))
  }

  // shortcut: every part gets `partSize`, no remainder on the last; the real
  // arithmetic belongs to the service spec.
  partPlan(
    _size: number,
    partSize: number,
    partNumbers: ReadonlyArray<number>,
  ): StoragePartPlan[] {
    return partNumbers.map((partNumber) => ({ partNumber, size: partSize }))
  }

  delete(filename: string): Promise<void> {
    this.deleted.push(filename)
    this.objects.delete(filename)
    return Promise.resolve()
  }

  exists(filename: string): Promise<boolean> {
    return Promise.resolve(this.objects.has(filename))
  }

  ensureReady(): Promise<void> {
    return Promise.resolve()
  }

  read(filename: string): Promise<StorageReadResponse> {
    const object = this.objects.get(filename)
    if (!object) {
      return Promise.reject(new Error(`StorageFake: no object ${filename}`))
    }
    return Promise.resolve({
      stream: Readable.from([object.body]),
      size: object.body.length,
      mimetype: object.mimetype,
    })
  }

  async readHead(filename: string, length: number): Promise<Buffer> {
    const { stream } = await this.read(filename)
    return (await buffer(stream)).subarray(0, length)
  }

  writeRaw(
    filename: string,
    body: Buffer,
    mimetype: string,
  ): Promise<StorageWriteRawResponse> {
    this.objects.set(filename, { body, mimetype })
    return Promise.resolve({ size: body.length })
  }

  async writeStream(
    filename: string,
    body: Readable,
    mimetype: string,
  ): Promise<StorageWriteRawResponse> {
    return this.writeRaw(filename, await buffer(body), mimetype)
  }

  initiateMultipartUpload(): Promise<{ uploadId: string | null }> {
    this.sequence += 1
    const uploadId = `upload-${this.sequence}`
    this.uploads.set(uploadId, new Map())
    return Promise.resolve({ uploadId })
  }

  generatePresignedUploadUrls(
    input: StoragePresignedUploadInput,
  ): Promise<StoragePresignedPart[]> {
    return Promise.resolve(
      input.parts.map((part) => ({
        partNumber: part.partNumber,
        url: `put:${part.partNumber}`,
        headers: {},
      })),
    )
  }

  async receiveUploadPart(
    input: StorageReceivePartInput,
  ): Promise<StoragePart> {
    const body = await buffer(input.body)
    const parts = this.partsOf(input.uploadId)
    parts.set(input.partNumber, body)
    this.uploads.set(input.uploadId, parts)
    return {
      partNumber: input.partNumber,
      eTag: `etag-${input.partNumber}`,
      size: body.length,
    }
  }

  listParts(input: StorageMultipartRef): Promise<StoragePart[]> {
    const parts = [...this.partsOf(input.uploadId).entries()]
    return Promise.resolve(
      parts
        .sort(([a], [b]) => a - b)
        .map(([partNumber, body]) => ({
          partNumber,
          eTag: `etag-${partNumber}`,
          size: body.length,
        })),
    )
  }

  /** Joins the declared parts; one the destination never got rejects, as S3 does. */
  completeMultipartUpload(
    input: StorageCompleteMultipartInput,
  ): Promise<{ size: number }> {
    const received = this.partsOf(input.uploadId)
    const bodies = input.parts.map((part) => received.get(part.partNumber))
    const body = Buffer.concat(bodies.filter((part) => part !== undefined))
    if (body.length === 0 || bodies.includes(undefined)) {
      return Promise.reject(
        new Error(`StorageFake: invalid parts for ${input.filename}`),
      )
    }
    this.objects.set(input.filename, { body, mimetype: '' })
    this.uploads.delete(input.uploadId ?? '')
    return Promise.resolve({ size: body.length })
  }

  abortMultipartUpload(input: StorageMultipartRef): Promise<void> {
    this.aborted.push(input)
    this.uploads.delete(input.uploadId ?? '')
    return Promise.resolve()
  }

  generatePresignedDownloadUrl(
    input: StoragePresignedDownloadInput,
  ): Promise<string> {
    this.signed.push(input)
    return Promise.resolve(`get:${input.filename}`)
  }

  generatePresignedDownloadUrls(
    inputs: StoragePresignedDownloadInput[],
  ): Promise<string[]> {
    this.signed.push(...inputs)
    return Promise.resolve(inputs.map((input) => `get:${input.filename}`))
  }

  async saveBuffer(input: StorageSaveBufferInput): Promise<string> {
    this.sequence += 1
    const id = `storage-${this.sequence}`
    const filename = `fake/${id}-${input.originalName}`
    await this.writeRaw(filename, input.buffer, input.mimetype)
    this.documents.set(id, filename)
    return id
  }

  readBuffer(storageId: string): Promise<Buffer | null> {
    const filename = this.documents.get(storageId) ?? ''
    return Promise.resolve(this.objects.get(filename)?.body ?? null)
  }

  async destroyBuffer(storageId: string): Promise<void> {
    const filename = this.documents.get(storageId)
    this.documents.delete(storageId)
    if (filename) await this.delete(filename)
  }

  async destroyBufferQuietly(storageId: string): Promise<void> {
    await this.destroyBuffer(storageId)
  }

  async readFileBuffer(
    driver: StorageDriverContract,
    filename: string,
  ): Promise<Buffer> {
    const { stream } = await driver.read(filename)
    return buffer(stream)
  }

  private partsOf(uploadId: string | null): Map<number, Buffer> {
    return this.uploads.get(uploadId ?? '') ?? new Map<number, Buffer>()
  }
}
