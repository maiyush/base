import type { Readable } from 'node:stream'

import { STORAGE_LOCATION } from '@lowcodejs/shared'
import type { TStorageLocation } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { LocalStorageContract } from '#services/storage/internal/local-storage/local-storage.contract'
import { S3StorageContract } from '#services/storage/internal/s3-storage/s3-storage.contract'
import type {
  StorageDriver,
  StorageDriverContract,
} from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'

import type {
  StorageCompleteMultipartInput,
  StorageInitiateMultipartInput,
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
import { DEFAULT_PART_SIZE, StorageContract } from './storage.contract'

@Service()
export default class StorageService implements StorageContract {
  constructor(
    private readonly local: LocalStorageContract,
    private readonly s3: S3StorageContract,
    private readonly config: StorageConfigContract,
    private readonly metaCache: StorageMetaCacheService,
    private readonly storages: StorageRepository,
  ) {}

  /**
   * Driver of the current workspace. It stopped being a getter because resolving the driver
   * became an environment Setting read; each customer points to their own
   * S3.
   */
  private async impl(): Promise<StorageDriverContract> {
    return this.forDriver(await this.config.driver())
  }

  partCount(size: number, partSize: number): number {
    return Math.max(1, Math.ceil(size / partSize))
  }

  partPlan(
    size: number,
    partSize: number,
    partNumbers: ReadonlyArray<number>,
  ): StoragePartPlan[] {
    const last = this.partCount(size, partSize)
    const lastSize = size - (last - 1) * partSize

    return partNumbers.map((partNumber) => {
      if (partNumber === last) return { partNumber, size: lastSize }
      return { partNumber, size: partSize }
    })
  }

  forDriver(driver: StorageDriver): StorageDriverContract {
    // TOTAL map over `STORAGE_LOCATION`: a new driver breaks compilation
    // here instead of falling into `local` by omission.
    const BY_DRIVER = {
      [STORAGE_LOCATION.LOCAL]: this.local,
      [STORAGE_LOCATION.S3]: this.s3,
    } as const satisfies Record<StorageDriver, StorageDriverContract>

    return BY_DRIVER[driver]
  }

  async delete(filename: string): Promise<void> {
    return (await this.impl()).delete(filename)
  }

  async exists(filename: string): Promise<boolean> {
    return (await this.impl()).exists(filename)
  }

  async ensureReady(): Promise<void> {
    return (await this.impl()).ensureReady()
  }

  async read(filename: string): Promise<StorageReadResponse> {
    return (await this.impl()).read(filename)
  }

  async readHead(filename: string, length: number): Promise<Buffer> {
    const { stream } = await this.read(filename)
    const chunks: Buffer[] = []
    let total = 0

    // Leaving the `for await` destroys the stream: the rest of the object is not transferred.
    for await (const chunk of stream) {
      // I/O boundary: the driver's stream yields `Buffer`, but the Node
      // iterator's type is `any`.
      if (!Buffer.isBuffer(chunk)) continue
      chunks.push(chunk)
      total += chunk.length
      if (total >= length) break
    }

    return Buffer.concat(chunks).subarray(0, length)
  }

  async writeRaw(
    filename: string,
    body: Buffer,
    mimetype: string,
  ): Promise<StorageWriteRawResponse> {
    return (await this.impl()).writeRaw(filename, body, mimetype)
  }

  async writeStream(
    filename: string,
    body: Readable,
    mimetype: string,
    size: number,
  ): Promise<StorageWriteRawResponse> {
    return (await this.impl()).writeStream(filename, body, mimetype, size)
  }

  async initiateMultipartUpload(
    input: StorageInitiateMultipartInput,
  ): Promise<{ uploadId: string | null }> {
    return (await this.impl()).initiateMultipartUpload(input)
  }

  async generatePresignedUploadUrls(
    input: StoragePresignedUploadInput,
  ): Promise<StoragePresignedPart[]> {
    return (await this.impl()).generatePresignedUploadUrls(input)
  }

  async listParts(input: StorageMultipartRef): Promise<StoragePart[]> {
    return (await this.impl()).listParts(input)
  }

  async completeMultipartUpload(
    input: StorageCompleteMultipartInput,
  ): Promise<{ size: number }> {
    return (await this.impl()).completeMultipartUpload(input)
  }

  async abortMultipartUpload(input: StorageMultipartRef): Promise<void> {
    return (await this.impl()).abortMultipartUpload(input)
  }

  async receiveUploadPart(
    input: StorageReceivePartInput,
  ): Promise<StoragePart> {
    // Always local: it is the only driver where the part goes through the backend.
    return this.local.receiveUploadPart(input)
  }

  async generatePresignedDownloadUrl(
    input: StoragePresignedDownloadInput,
  ): Promise<string> {
    return (await this.signerOf(input)).generatePresignedDownloadUrl(input)
  }

  /**
   * Signs each file through the driver it is on (`location`), not only through the
   * current one. Switching local -> S3 left the not yet migrated file with a bucket
   * URL, which answered 404 until the migration reached it. One batch per
   * driver, and the result comes back in input order.
   */
  async generatePresignedDownloadUrls(
    inputs: StoragePresignedDownloadInput[],
  ): Promise<string[]> {
    const groups = new Map<
      StorageDriverContract,
      Array<{ index: number; input: StoragePresignedDownloadInput }>
    >()

    for (const [index, input] of inputs.entries()) {
      const driver = await this.signerOf(input)
      const group = groups.get(driver) ?? []
      group.push({ index, input })
      groups.set(driver, group)
    }

    const urls: string[] = new Array<string>(inputs.length).fill('')
    for (const [driver, group] of groups) {
      const signed = await driver.generatePresignedDownloadUrls(
        group.map((entry) => entry.input),
      )
      group.forEach((entry, position) => {
        urls[entry.index] = signed[position] ?? ''
      })
    }

    return urls
  }

  private async signerOf(
    input: StoragePresignedDownloadInput,
  ): Promise<StorageDriverContract> {
    if (input.location) return this.driverOf(input.location)
    return this.impl()
  }

  async saveBuffer(input: StorageSaveBufferInput): Promise<string> {
    // The key carries the environment prefix and 16 random bytes; it is what
    // separates one customer namespace from another. For an optimizable image it is already
    // born `.webp`, **regardless** of there being a conversion job -- that is why the
    // caller that passes `PENDING` needs to enqueue the optimization.
    const filename = this.config.buildKey({
      originalName: input.originalName,
      mimetype: input.mimetype,
    })

    const { size } = await this.writeRaw(filename, input.buffer, input.mimetype)

    // Born `UPLOADED` because the binary was already written above: `PENDING` belongs to the
    // multipart flow, where the document precedes the bytes.
    return this.storages.recordStored({
      filename,
      mimetype: input.mimetype,
      originalName: input.originalName,
      size,
      location: await this.config.driver(),
      partSize: DEFAULT_PART_SIZE,
      optimization: input.optimization,
      owner: input.ownerId,
    })
  }

  /**
   * The driver of a document, tolerating an absent `location`.
   *
   * `location` is `required` in the schema but was **backfilled by a migration**, and a
   * document older than it may not have it. `forDriver(undefined)` returns
   * `undefined` from the map, and the error that comes out of that is a `TypeError` with no relation
   * at all to what happened.
   */
  private driverOf(
    location: TStorageLocation | undefined,
  ): StorageDriverContract {
    if (!location) return this.local
    return this.forDriver(location)
  }

  async readBuffer(storageId: string): Promise<Buffer | null> {
    const document = await this.storages.findActive(storageId)

    if (!document) return null

    // `forDriver(document.location)`, not the current driver: the migration between
    // local and s3 exists precisely because the document and the active driver diverge
    // during and after it. Reading through the current one raises for every document that
    // has not migrated yet, and the whole batch would fall into FAILED because of that.
    //
    // A document without `location` -- those the backfill migration did not reach --
    // would fall into an unreadable `TypeError` coming from the drivers map. The fallback
    // returns a domain error, which is what the caller knows how to report.
    return this.readFileBuffer(
      this.driverOf(document.location),
      document.filename,
    )
  }

  async readFileBuffer(
    driver: StorageDriverContract,
    filename: string,
  ): Promise<Buffer> {
    const source = await driver.read(filename)

    const chunks: Array<Buffer> = []
    for await (const chunk of source.stream) {
      // `Readable` iterates `any`; the file arrives as bytes, or text.
      const data: unknown = chunk
      if (Buffer.isBuffer(data)) chunks.push(data)
      else if (data instanceof Uint8Array) chunks.push(Buffer.from(data))
      else if (typeof data === 'string') chunks.push(Buffer.from(data))
    }

    return Buffer.concat(chunks)
  }

  async destroyBufferQuietly(storageId: string, logTag: string): Promise<void> {
    try {
      await this.destroyBuffer(storageId)
    } catch (error) {
      logger.warn(
        { err: error },
        `[${logTag}] falha ao apagar o arquivo ${storageId}:`,
      )
    }
  }

  async destroyBuffer(storageId: string): Promise<void> {
    const document = await this.storages.detail(storageId)
    if (!document) return

    let removed = false
    try {
      // It is `forDriver(document.location)`, not the current driver: deleting through the
      // current one does not reach the binary that still lives on the old driver. The
      // driver throws when the binary did not leave.
      await this.driverOf(document.location).delete(document.filename)
      removed = true
    } catch (error) {
      // `forDriver` of a document without `location` -- those the
      // backfill migration did not reach -- raises here, and so does the driver that could not
      // delete. The document stays, and the next sweep tries again.
      logger.warn(
        { err: error },
        `[Storage] Falha ao apagar ${document.filename}:`,
      )
    }

    this.metaCache.invalidate(document.filename)

    // **It only deletes the document if the binary left.** Deleting the document with the
    // binary still there loses the only pointer that existed to it: neither the migration
    // nor a future sweep can find it again. With the document alive,
    // the next sweep tries again.
    if (removed) await this.storages.delete(document._id)
  }
}
