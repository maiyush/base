import { STORAGE_OPTIMIZATION, STORAGE_STATUS } from '@lowcodejs/shared'
import type {
  Merge,
  TStorageLocation,
  TStorageOptimization,
  TStorageStatus,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  StorageCompleteError,
  StorageExtensionError,
  StorageSizeError,
} from './storage.errors'

export type StorageProps = {
  readonly id: string
  /** The key in the driver; it never changes, every issued URL points to it. */
  readonly filename: string
  readonly mimetype: string
  readonly originalName: string
  size: number
  readonly location: TStorageLocation
  status: TStorageStatus
  /** The multipart open at the destination; `null` once it is closed. */
  uploadId: string | null
  readonly partSize: number | null
  readonly optimization: TStorageOptimization
  readonly owner: string | null
}

/** What every file is born with; the status comes from how it is born. */
export type StorageCreateInput = {
  readonly id: string
  readonly filename: string
  readonly mimetype: string
  readonly originalName: string
  readonly size: number
  readonly location: TStorageLocation
  readonly partSize: number | null
  readonly optimization: TStorageOptimization
  readonly owner: string | null
}

/** A multipart upload also carries the id the destination gave it. */
export type StorageOpenUploadInput = Merge<
  StorageCreateInput,
  { readonly uploadId: string | null }
>

/**
 * The metadata of one stored file: where its bytes live, who sent them and
 * where the upload stands. The bytes are the `StorageContract` (local
 * disk or S3); persistence of this record is the `StorageRepository`.
 */
export class Storage {
  /**
   * The upload lifecycle. Only an open multipart moves, and only the
   * `complete` route promotes it; a stored file is final.
   */
  private static readonly TRANSITIONS = {
    [STORAGE_STATUS.PENDING]: [STORAGE_STATUS.UPLOADED],
    [STORAGE_STATUS.UPLOADED]: [],
    [STORAGE_STATUS.FAILED]: [],
  } as const satisfies Record<TStorageStatus, ReadonlyArray<TStorageStatus>>

  /** The images the platform converts to WebP, on both sides. */
  private static readonly CONVERTED_TO_WEBP: ReadonlyArray<string> = [
    'jpg',
    'jpeg',
    'png',
  ]

  private constructor(private readonly props: StorageProps) {}

  /**
   * The extension of the **sent name** against the operator's list; an empty
   * list means no restriction (an operator who cleared the field must still
   * upload). `webp` rides along when the list accepts an image the platform
   * converts: the rich editor converts before the upload and sends the file
   * renamed, so `jpg;jpeg;png;pdf` (the default) used to refuse every editor
   * image. WebP is an image format without the surface of `svg` or `html`.
   */
  static admitExtension(
    extension: string,
    accepted: ReadonlySet<string>,
  ): Either<StorageExtensionError, string> {
    if (accepted.size === 0 || accepted.has(extension)) return right(extension)
    if (
      extension === 'webp' &&
      Storage.CONVERTED_TO_WEBP.some((item) => accepted.has(item))
    )
      return right(extension)
    return left({
      code: 'STORAGE_EXTENSION_NOT_ALLOWED',
      extension,
      accepted: [...accepted],
    })
  }

  /**
   * The upload cap. Checked twice: on the size the client declares when the
   * upload opens, and on the size the destination reports when it closes (the
   * only number to trust: declaring 1 byte and sending 15 GiB in that single
   * part used to pass).
   */
  static admitSize(
    size: number,
    maxSize: number,
  ): Either<StorageSizeError, number> {
    if (size > maxSize) return left({ code: 'STORAGE_TOO_LARGE', maxSize })
    return right(size)
  }

  /**
   * A multipart upload opened at the destination. The record comes before
   * the bytes: it gives the client an id to resume with after a reload, and
   * the server a pointer to abort an abandoned upload. The size is the one
   * the client declared.
   */
  static openUpload(input: StorageOpenUploadInput): Storage {
    return new Storage({
      ...Storage.born(input),
      status: STORAGE_STATUS.PENDING,
      uploadId: input.uploadId,
    })
  }

  /**
   * A file whose bytes the server already wrote: born `UPLOADED`, with no
   * multipart open (`PENDING` belongs to the multipart flow).
   */
  static stored(input: StorageCreateInput): Storage {
    return new Storage({
      ...Storage.born(input),
      status: STORAGE_STATUS.UPLOADED,
      uploadId: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: StorageProps): Storage {
    return new Storage({ ...props })
  }

  private static born(
    input: StorageCreateInput,
  ): Omit<StorageProps, 'status' | 'uploadId'> {
    return {
      id: input.id,
      filename: input.filename,
      mimetype: input.mimetype,
      originalName: input.originalName,
      size: input.size,
      location: input.location,
      partSize: input.partSize,
      optimization: input.optimization,
      owner: input.owner,
    }
  }

  /**
   * The destination closed the multipart: the file exists for the rest of
   * the system. The size becomes the one the destination reported, the
   * number to trust; the client only declared one.
   */
  complete(reportedSize: number): Either<StorageCompleteError, Storage> {
    const allowed: ReadonlyArray<TStorageStatus> =
      Storage.TRANSITIONS[this.props.status]
    if (!allowed.includes(STORAGE_STATUS.UPLOADED))
      return left({ code: 'STORAGE_UPLOAD_NOT_PENDING' })

    this.props.status = STORAGE_STATUS.UPLOADED
    this.props.size = reportedSize
    this.props.uploadId = null
    return right(this)
  }

  /** The WebP conversion still has to run, in the queue, after the complete. */
  awaitsOptimization(): boolean {
    return this.props.optimization === STORAGE_OPTIMIZATION.PENDING
  }

  get id(): string {
    return this.props.id
  }

  snapshot(): Readonly<StorageProps> {
    return { ...this.props }
  }
}
