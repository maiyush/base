import { Readable } from 'node:stream'

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListPartsCommand,
  type ListPartsCommandOutput,
  PutBucketCorsCommand,
  PutObjectCommand,
  UploadPartCommand,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type {
  StorageCompleteMultipartInput,
  StorageInitiateMultipartInput,
  StorageMultipartRef,
  StoragePart,
  StoragePresignedDownloadInput,
  StoragePresignedPart,
  StoragePresignedUploadInput,
  StorageReadResponse,
  StorageWriteRawResponse,
} from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { Env } from '#start/env'

import { S3StorageContract } from './s3-storage.contract'

/** What the single `PUT` must repeat with the signed value. */
const SIGNED_SINGLE_UPLOAD_HEADERS = new Set(['content-type', 'content-length'])

/** What a multipart part must repeat with the signed value. */
const SIGNED_PART_HEADERS = new Set(['content-length'])

@Service()
export default class S3StorageService implements S3StorageContract {
  /**
   * Buckets that already received the CORS policy in this process. Without this the
   * policy would be resent on every upload, and applying it only on creation would leave
   * out every bucket that already existed before this version.
   *
   * The key is `client fingerprint + bucket`, not the bucket name:
   * bucket and credential are **per workspace**, so two environments with a
   * same-named bucket on different S3 accounts shared the mark — the second never
   * got the policy, and without `ExposeHeaders: ["ETag"]` the
   * `CompleteMultipartUpload` fails at the end of the whole upload.
   */
  private readonly corsApplied = new Set<string>()

  /** Buckets checked (they exist, or were created) in this process; same key. */
  private readonly bucketsReady = new Set<string>()

  constructor(private readonly config: StorageConfigContract) {}

  /** Bucket of the current workspace; each customer may have their own. */
  private bucket(): Promise<string> {
    return this.config.bucket()
  }

  async ensureReady(): Promise<void> {
    const bucket = await this.bucket()
    const ready = `${await this.config.clientFingerprint()}|${bucket}`
    // One check per bucket and credential in the process, like CORS. Before,
    // every `writeRaw` and every upload paid one extra HeadBucket.
    if (this.bucketsReady.has(ready)) return

    const client = await this.config.s3Client()
    const endpoint = await this.config.endpoint()

    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }))
      logger.info(`[Storage S3] Bucket "${bucket}" existe em ${endpoint}`)
    } catch (error) {
      // Only creates when the bucket **does not exist**. With 403 (a credential without
      // HeadBucket, or a bucket of another account) the former CreateBucket failed
      // with an error that said nothing about the cause -- or created a bucket
      // nobody asked for.
      if (!this.isNotFound(error)) throw error
      logger.info(`[Storage S3] Bucket "${bucket}" não encontrado, criando...`)
      await client.send(new CreateBucketCommand({ Bucket: bucket }))
      logger.info(`[Storage S3] Bucket "${bucket}" criado com sucesso`)
    }

    await this.ensureCors()
    this.bucketsReady.add(ready)
  }

  /** HeadBucket answers 404 without a body: the SDK delivers it as `NotFound`. */
  private isNotFound(error: unknown): boolean {
    if (!(error instanceof Error)) return false
    if (error.name === 'NotFound' || error.name === 'NoSuchBucket') return true
    const status: unknown = Reflect.get(error, '$metadata')
    return (
      typeof status === 'object' &&
      status !== null &&
      Reflect.get(status, 'httpStatusCode') === 404
    )
  }

  /**
   * The browser does a `PUT` of each part straight into the bucket, so CORS needs
   * to allow the method **and** expose the `ETag` header. Without the expose `fetch`/XHR reads
   * `ETag` as `null`, and `CompleteMultipartUpload` fails at the end of the whole
   * upload without any symptom before that.
   */
  private async ensureCors(): Promise<void> {
    const bucket = await this.bucket()
    const applied = `${await this.config.clientFingerprint()}|${bucket}`
    if (this.corsApplied.has(applied)) return

    const origins = [Env.APP_CLIENT_URL, ...Env.CORS_ORIGINS]

    try {
      await (
        await this.config.s3Client()
      ).send(
        new PutBucketCorsCommand({
          Bucket: bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedMethods: ['GET', 'PUT', 'HEAD'],
                AllowedOrigins: origins,
                AllowedHeaders: ['*'],
                ExposeHeaders: ['ETag'],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      )
      this.corsApplied.add(applied)
    } catch (error) {
      // A credential without PutBucketCors permission cannot bring down the upload:
      // the operator configures the policy by hand and the rest keeps working.
      logger.warn(
        { err: error },
        '[Storage S3] Não foi possível aplicar o CORS:',
      )
    }
  }

  async delete(filename: string): Promise<void> {
    // DeleteObject is idempotent: a missing key answers 204, so any error
    // here is a real failure and reaches the caller.
    await (
      await this.config.s3Client()
    ).send(
      new DeleteObjectCommand({ Bucket: await this.bucket(), Key: filename }),
    )
  }

  async exists(filename: string): Promise<boolean> {
    try {
      await (
        await this.config.s3Client()
      ).send(
        new HeadObjectCommand({ Bucket: await this.bucket(), Key: filename }),
      )
      return true
    } catch (error) {
      if (this.isNotFound(error)) return false
      throw error
    }
  }

  async read(filename: string): Promise<StorageReadResponse> {
    const result = await (
      await this.config.s3Client()
    ).send(new GetObjectCommand({ Bucket: await this.bucket(), Key: filename }))

    if (!result.Body) {
      throw new Error(`[Storage S3] Empty body for ${filename}`)
    }

    const body = result.Body
    if (!(body instanceof Readable)) {
      throw new Error(`[Storage S3] Unexpected body type for ${filename}`)
    }

    return {
      stream: body,
      size: result.ContentLength ?? 0,
      mimetype: result.ContentType ?? 'application/octet-stream',
      ...(result.ETag && { etag: result.ETag }),
      ...(result.LastModified && { lastModified: result.LastModified }),
    }
  }

  async writeRaw(
    filename: string,
    body: Buffer,
    mimetype: string,
  ): Promise<StorageWriteRawResponse> {
    await this.ensureReady()

    await (
      await this.config.s3Client()
    ).send(
      new PutObjectCommand({
        Bucket: await this.bucket(),
        Key: filename,
        Body: body,
        ContentType: mimetype,
        ContentLength: body.length,
      }),
    )

    return { size: body.length }
  }

  async writeStream(
    filename: string,
    body: Readable,
    mimetype: string,
    size: number,
  ): Promise<StorageWriteRawResponse> {
    await this.ensureReady()

    // `ContentLength` goes along: without it the SDK does not know the size of a
    // stream and refuses the PutObject.
    await (
      await this.config.s3Client()
    ).send(
      new PutObjectCommand({
        Bucket: await this.bucket(),
        Key: filename,
        Body: body,
        ContentType: mimetype,
        ContentLength: size,
      }),
    )

    return { size }
  }

  async initiateMultipartUpload(
    input: StorageInitiateMultipartInput,
  ): Promise<{ uploadId: string | null }> {
    await this.ensureReady()

    // Fits in one part: a presigned `PutObject` solves it, without an open multipart
    // to expire or abort later.
    if (input.partCount <= 1) return { uploadId: null }

    const result = await (
      await this.config.s3Client()
    ).send(
      new CreateMultipartUploadCommand({
        Bucket: await this.bucket(),
        Key: input.filename,
        ContentType: input.mimetype,
      }),
    )

    if (!result.UploadId) {
      throw new Error(`[Storage S3] Sem UploadId para ${input.filename}`)
    }

    return { uploadId: result.UploadId }
  }

  async generatePresignedUploadUrls(
    input: StoragePresignedUploadInput,
  ): Promise<StoragePresignedPart[]> {
    const client = await this.config.s3Client()
    const Bucket = await this.bucket()

    // Type and size go into the signature (`backend.md` §5.4): without
    // `signableHeaders` the presigner signs neither `content-type` nor
    // `content-length`, and the bucket accepted SVG on a URL issued for PNG, or
    // a file larger than declared. Each part's `ContentLength` is the planned
    // one; the multipart total is proven in `complete`.
    // https://github.com/aws/aws-sdk-js-v3/tree/main/packages/s3-request-presigner#get-presigned-url-with-headers-that-should-be-signed
    if (input.uploadId === null) {
      const [part] = input.parts
      if (!part) {
        throw new Error(`[Storage S3] Upload sem parte: ${input.filename}`)
      }
      const url = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket,
          Key: input.filename,
          ContentType: input.mimetype,
          ContentLength: part.size,
        }),
        {
          expiresIn: input.expiresIn,
          signableHeaders: SIGNED_SINGLE_UPLOAD_HEADERS,
        },
      )

      return [
        { partNumber: 1, url, headers: { 'Content-Type': input.mimetype } },
      ]
    }

    const uploadId = input.uploadId

    // The multipart type was bound in `CreateMultipartUpload`; the part only
    // carries the size.
    return Promise.all(
      input.parts.map(async (part) => {
        const url = await getSignedUrl(
          client,
          new UploadPartCommand({
            Bucket,
            Key: input.filename,
            UploadId: uploadId,
            PartNumber: part.partNumber,
            ContentLength: part.size,
          }),
          {
            expiresIn: input.expiresIn,
            signableHeaders: SIGNED_PART_HEADERS,
          },
        )

        return { partNumber: part.partNumber, url, headers: {} }
      }),
    )
  }

  async listParts(input: StorageMultipartRef): Promise<StoragePart[]> {
    if (input.uploadId === null) return this.listSinglePart(input.filename)

    const client = await this.config.s3Client()
    const Bucket = await this.bucket()
    const parts: StoragePart[] = []
    let marker: string | undefined = undefined

    // S3 paginates at 1000 parts; a 15 GB file in 8 MiB parts goes beyond
    // that, and stopping at the first page would make the client resend the rest.
    do {
      const page: ListPartsCommandOutput = await client.send(
        new ListPartsCommand({
          Bucket,
          Key: input.filename,
          UploadId: input.uploadId,
          PartNumberMarker: marker,
        }),
      )

      for (const part of page.Parts ?? []) {
        if (!part.PartNumber || !part.ETag) continue
        parts.push({
          partNumber: part.PartNumber,
          eTag: part.ETag.replaceAll('"', ''),
          size: part.Size ?? 0,
        })
      }

      marker = undefined
      if (page.IsTruncated && page.NextPartNumberMarker) {
        marker = page.NextPartNumberMarker
      }
    } while (marker !== undefined)

    return parts
  }

  /** Simple upload: either the object is there whole, or there is no part at all. */
  private async listSinglePart(filename: string): Promise<StoragePart[]> {
    try {
      const head = await (
        await this.config.s3Client()
      ).send(
        new HeadObjectCommand({ Bucket: await this.bucket(), Key: filename }),
      )

      return [
        {
          partNumber: 1,
          eTag: (head.ETag ?? '').replaceAll('"', ''),
          size: head.ContentLength ?? 0,
        },
      ]
    } catch (error) {
      if (this.isNotFound(error)) return []
      throw error
    }
  }

  async completeMultipartUpload(
    input: StorageCompleteMultipartInput,
  ): Promise<{ size: number }> {
    if (input.uploadId !== null) {
      const parts = [...input.parts].sort((a, b) => a.partNumber - b.partNumber)

      await (
        await this.config.s3Client()
      ).send(
        new CompleteMultipartUploadCommand({
          Bucket: await this.bucket(),
          Key: input.filename,
          UploadId: input.uploadId,
          MultipartUpload: {
            Parts: parts.map((part) => ({
              PartNumber: part.partNumber,
              ETag: `"${part.eTag}"`,
            })),
          },
        }),
      )
    }

    // `Complete` does not return the size of the reassembled object, and adding up the parts
    // would trust a number that came from the client.
    const head = await (
      await this.config.s3Client()
    ).send(
      new HeadObjectCommand({
        Bucket: await this.bucket(),
        Key: input.filename,
      }),
    )

    return { size: head.ContentLength ?? 0 }
  }

  async abortMultipartUpload(input: StorageMultipartRef): Promise<void> {
    if (input.uploadId === null) {
      await this.delete(input.filename)
      return
    }

    await (
      await this.config.s3Client()
    ).send(
      new AbortMultipartUploadCommand({
        Bucket: await this.bucket(),
        Key: input.filename,
        UploadId: input.uploadId,
      }),
    )
  }

  async generatePresignedDownloadUrl(
    input: StoragePresignedDownloadInput,
  ): Promise<string> {
    const [url] = await this.generatePresignedDownloadUrls([input])
    return url ?? ''
  }

  async generatePresignedDownloadUrls(
    inputs: StoragePresignedDownloadInput[],
  ): Promise<string[]> {
    if (inputs.length === 0) return []

    // Client, bucket and signing date resolved once for the whole
    // batch: they are what costs the Setting read.
    const client = await this.config.s3Client()
    const Bucket = await this.bucket()
    const signingDate = this.config.stableSigningDate()

    return Promise.all(
      inputs.map((input) =>
        getSignedUrl(
          client,
          new GetObjectCommand({
            Bucket,
            Key: input.filename,
            ResponseContentDisposition: this.disposition(input),
            // The object may have been written without a content-type (the write presign
            // does not declare it on purpose); the database is the source of truth.
            ResponseContentType: input.mimetype,
          }),
          { expiresIn: input.expiresIn, signingDate },
        ),
      ),
    )
  }

  /**
   * It was `inline` by default, becoming `attachment` only when `download` came
   * marked, and without looking at the mimetype -- the opposite of the local driver, which only displays
   * when asked AND the type is in the allowlist. A `.svg` or `.html` sent by a
   * user ran on the bucket origin with the session of whoever opened the link.
   *
   * `resolveDisposition` is the same method the local driver hook consumes:
   * the rule has a single owner, not two copies that already diverged once.
   */
  private disposition(
    input: StoragePresignedDownloadInput,
  ): string | undefined {
    if (!input.originalName) return undefined

    const mode = this.config.resolveDisposition(
      input.download !== true,
      input.mimetype,
    )

    return this.config.contentDisposition(mode, input.originalName)
  }
}
