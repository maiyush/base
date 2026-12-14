import type { Readable } from 'node:stream'

import type {
  STORAGE_OPTIMIZATION,
  Merge,
  TStorageLocation,
  ValueOf,
} from '@lowcodejs/shared'

import type { StorageDriver } from '../storage-config/storage-config.contract'

export type { StorageDriver } from '../storage-config/storage-config.contract'

export type StorageReadResponse = {
  readonly stream: Readable
  readonly size: number
  readonly mimetype: string
  /**
   * HTTP cache validators. They come along because whoever serves the file needs
   * them at the same moment it needs the body — and without that the
   * content-disposition hook reimplemented the read with raw `node:fs` and `@aws-sdk`
   * just to be able to build `etag`/`last-modified`.
   */
  readonly etag?: string
  readonly lastModified?: Date
}

export type StorageWriteRawResponse = {
  readonly size: number
}

/**
 * Smallest part S3 accepts in a multipart, except the last. A part below
 * that makes the whole `CompleteMultipartUpload` fail with `EntityTooSmall`,
 * and the error only shows at the end, after all parts are uploaded.
 */
export const MIN_PART_SIZE = 5 * 1024 * 1024

/** Part size returned to the client to slice the file. */
export const DEFAULT_PART_SIZE = 8 * 1024 * 1024

/** Validity of the part upload signed URLs (`create`, `parts`). */
export const UPLOAD_URL_TTL_SECONDS = 12 * 60 * 60

/** Validity of the read signed URLs (`download`, `changes`). */
export const DOWNLOAD_URL_TTL_SECONDS = 60 * 60

/** A part already written at the target. `eTag` without the quotes S3 returns. */
export type StoragePart = {
  readonly partNumber: number
  readonly eTag: string
  readonly size: number
}

export type StoragePresignedPart = {
  readonly partNumber: number
  readonly url: string
  /**
   * Headers the `PUT` must carry with the exact value: they are part of the
   * signature, and the target refuses a differing upload with 403
   * (`backend.md` §5.4). `Content-Length` is not listed because the browser
   * writes it from the body on its own, and it is signed too.
   */
  readonly headers: Readonly<Record<string, string>>
}

/** A part to sign, with the exact size the target will accept. */
export type StoragePartPlan = {
  readonly partNumber: number
  readonly size: number
}

/**
 * A null `uploadId` means a simple upload: the file fits in one part and there is no
 * open multipart at the target. The driver decides — S3 skips the multipart
 * in that case, local opens one anyway so as not to have a second write
 * path.
 */
export type StorageMultipartRef = {
  readonly filename: string
  readonly uploadId: string | null
}

export type StorageInitiateMultipartInput = {
  readonly filename: string
  readonly mimetype: string
  readonly partCount: number
}

export type StoragePresignedUploadInput = Merge<
  StorageMultipartRef,
  {
    readonly mimetype: string
    readonly parts: ReadonlyArray<StoragePartPlan>
    readonly expiresIn: number
  }
>

/**
 * The `size` of each part does not go in: neither S3 nor the local driver need it
 * to reassemble, and the client is the only source that would have that number.
 */
export type StorageCompleteMultipartInput = Merge<
  StorageMultipartRef,
  { readonly parts: ReadonlyArray<Pick<StoragePart, 'partNumber' | 'eTag'>> }
>

export type StorageReceivePartInput = {
  readonly uploadId: string
  readonly partNumber: number
  readonly body: Readable
}

export type StoragePresignedDownloadInput = {
  readonly filename: string
  readonly expiresIn: number
  readonly mimetype?: string
  readonly originalName?: string
  readonly download?: boolean
  /**
   * Where the file actually is (`storage.location`). Absent, the current driver
   * applies. Present, the URL is signed by it: after switching the driver,
   * the not yet migrated file stays downloadable through the previous one.
   */
  readonly location?: TStorageLocation
}

/** Input of `StorageContract.saveBuffer`. */
export type StorageSaveBufferInput = {
  readonly buffer: Buffer
  readonly originalName: string
  readonly mimetype: string
  readonly ownerId: string
  /**
   * `SKIPPED` for what will never be an image (spreadsheet, `.zip`); `PENDING` for
   * a user attachment, and in that case **the caller enqueues** the conversion job.
   */
  readonly optimization: ValueOf<typeof STORAGE_OPTIMIZATION>
}

/**
 * What **every** storage driver honors.
 *
 * `receiveUploadPart` is not here on purpose: writing a part that arrived
 * at the application itself only makes sense on the local filesystem — with S3 the signed URL
 * points to the bucket and the part never goes through the backend. While
 * the method lived in the common contract, the S3 driver implemented it with a
 * `throw` (and even dropped the signature parameter), and the caller
 * compensated by asking which driver was active before using the abstraction.
 */
export abstract class StorageDriverContract {
  /** Removes the object; one already gone resolves, any other failure rejects. */
  abstract delete(filename: string): Promise<void>
  /** `false` only when the object is not there; any other failure rejects. */
  abstract exists(filename: string): Promise<boolean>
  /**
   * Makes the target ready for writing. On S3 creates the bucket and applies CORS;
   * on local ensures the directory. Each driver answers for its own preparation.
   */
  abstract ensureReady(): Promise<void>
  abstract read(filename: string): Promise<StorageReadResponse>
  abstract writeRaw(
    filename: string,
    body: Buffer,
    mimetype: string,
  ): Promise<StorageWriteRawResponse>
  /**
   * `writeRaw` without holding the whole file in memory: the body comes as a stream and
   * `size` is the size it has (S3 requires `ContentLength` before the
   * first byte). It is what the migration between drivers uses.
   */
  abstract writeStream(
    filename: string,
    body: Readable,
    mimetype: string,
    size: number,
  ): Promise<StorageWriteRawResponse>

  /** Opens the upload at the target. Returns a null `uploadId` when it is a simple upload. */
  abstract initiateMultipartUpload(
    input: StorageInitiateMultipartInput,
  ): Promise<{ uploadId: string | null }>

  /**
   * One URL per part, with expiry. The client does `PUT` straight on them: the
   * binary does not go through the application when the target is S3.
   */
  abstract generatePresignedUploadUrls(
    input: StoragePresignedUploadInput,
  ): Promise<StoragePresignedPart[]>

  /** Parts already received by the target. It is what allows resuming where it stopped. */
  abstract listParts(input: StorageMultipartRef): Promise<StoragePart[]>

  /** Reassembles the file from the parts and returns the final size. */
  abstract completeMultipartUpload(
    input: StorageCompleteMultipartInput,
  ): Promise<{ size: number }>

  /** Discards the parts of an upload that will not be completed. */
  abstract abortMultipartUpload(input: StorageMultipartRef): Promise<void>

  /** A read URL with expiry. Never the raw and permanent object URL. */
  abstract generatePresignedDownloadUrl(
    input: StoragePresignedDownloadInput,
  ): Promise<string>

  /**
   * Several read URLs at once. It exists because resolving the target costs
   * one environment Setting read, and a records listing carries
   * dozens of attachments: signing one by one would turn a response into dozens
   * of database round trips.
   */
  abstract generatePresignedDownloadUrls(
    inputs: StoragePresignedDownloadInput[],
  ): Promise<string[]>
}

/**
 * The facade. Besides what every driver does, it resolves the current workspace
 * driver and exposes the operations that are **local's**, dispatching to it without
 * asking the caller.
 */
export abstract class StorageContract extends StorageDriverContract {
  /** An explicit driver, for whoever needs to talk to a specific side. */
  abstract forDriver(driver: StorageDriver): StorageDriverContract

  /** How many parts a file of `size` bytes has: at least one. */
  abstract partCount(size: number, partSize: number): number

  /**
   * The size of each requested part: `partSize` for all, the remainder for the
   * last. It is the number that goes into the signature, so the target refuses
   * a part larger or smaller than planned.
   */
  abstract partPlan(
    size: number,
    partSize: number,
    partNumbers: ReadonlyArray<number>,
  ): StoragePartPlan[]

  /**
   * Makes the target ready for writing: creates the bucket and applies the
   * CORS policy on S3, ensures the directory on local. Replaces `ensureBucket()`,
   * which was the vocabulary of a single driver and was therefore called behind an
   * `if (driver === 's3')` — so switching **to** local never provisioned
   * anything.
   */
  abstract override ensureReady(): Promise<void>

  /**
   * Writes a part that arrived at the application itself. Always on the local driver:
   * it is the only path where the part goes through the backend.
   */
  abstract receiveUploadPart(
    input: StorageReceivePartInput,
  ): Promise<StoragePart>

  /**
   * A buffer the application already has at hand becomes a Storage document.
   *
   * It was born absorbing the `save` of `table/file-import/import-file-storage/`, which
   * was generic but hardcoded `optimization: SKIPPED` -- right for a spreadsheet,
   * **wrong** for a user attachment, which needs to go through the WebP
   * conversion. There are two callers with opposite needs, so the decision became a
   * parameter.
   *
   * **Enqueuing the optimization is still the caller's job.** It is where the repository
   * already put it (`features/workspace/files/complete/complete.use-case.ts`), and
   * pulling it here would close a DI cycle: the optimization worker injects this
   * same facade. Without that, an image written with `PENDING` keeps the original
   * bytes under a `.webp` key -- `buildKey` names every optimizable image
   * that way, regardless of there being a job.
   */
  abstract saveBuffer(input: StorageSaveBufferInput): Promise<string>

  /**
   * The object's first `length` bytes, without downloading the rest: enough
   * to check the magic number in `complete`.
   */
  abstract readHead(filename: string, length: number): Promise<Buffer>

  /**
   * The content of a Storage document, in memory.
   *
   * `null` when the document does not exist or is in the trash. It absorbed the `load`
   * of `table/file-import/import-file-storage/`, which was the only way to read
   * a Storage by id -- the driver `read` asks for the `filename`, and whoever only has the
   * id would have to query the Model, which belongs to another entity.
   */
  abstract readBuffer(storageId: string): Promise<Buffer | null>

  /**
   * Deletes the binary **and** the document.
   *
   * It absorbed the `remove` of `import-file-storage/`. An absent binary does not prevent the
   * document from leaving: the intended result -- no longer existing -- already
   * holds for it.
   */
  abstract destroyBuffer(storageId: string): Promise<void>

  /**
   * A `destroyBuffer` that never raises: the failure becomes a `console.warn` with the
   * `logTag` prefix. For orphan disposal and sweeps, where a binary that
   * resists cannot bring down the already written outcome nor lock the others.
   */
  abstract destroyBufferQuietly(
    storageId: string,
    logTag: string,
  ): Promise<void>

  /**
   * The whole file in memory, read through the given `driver` -- the document's,
   * not the current one (the optimization worker reads from where the file is).
   */
  abstract readFileBuffer(
    driver: StorageDriverContract,
    filename: string,
  ): Promise<Buffer>
}
