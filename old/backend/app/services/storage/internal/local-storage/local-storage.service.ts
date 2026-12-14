import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import {
  access,
  mkdir,
  readdir,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Transform, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { Service } from 'fastify-decorators'

import { DEFAULT_PART_SIZE } from '#services/storage/storage.contract'
import type {
  StorageCompleteMultipartInput,
  StorageInitiateMultipartInput,
  StorageMultipartRef,
  StoragePart,
  StoragePresignedDownloadInput,
  StoragePresignedPart,
  StoragePresignedUploadInput,
  StorageReadResponse,
  StorageReceivePartInput,
  StorageWriteRawResponse,
} from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'

import { LocalStorageContract } from './local-storage.contract'

/** `<numero da parte>.<md5>.part` — the md5 in the name avoids rereading the part to compute the ETag. */
const PART_FILE_PATTERN = /^(\d+)\.([0-9a-f]{32})\.part$/

/**
 * Byte cap of a part.
 *
 * The signed URL does not say **how much** may arrive on it, and the write went straight
 * to disk without counting anything: a 15 GiB `PUT` on an 8 MiB part was
 * accepted, and the URL is valid for 12h. It is the same number `create` slices the
 * file with, so a legitimate part never touches it.
 */
const MAX_PART_BYTES = DEFAULT_PART_SIZE

@Service()
export default class LocalStorageService implements LocalStorageContract {
  /**
   * Parts being written now, by `upload:parte`. Checking `hasPart` and only
   * then renaming is not atomic: two PUTs of the same part that finish
   * together both passed the check and left two parts with the
   * same number. The local driver lives in a single process, and it is there that the browser
   * retry lands.
   */
  private readonly inFlight = new Set<string>()

  constructor(private readonly config: StorageConfigContract) {}

  async ensureReady(): Promise<void> {
    const storagePath = this.config.localPath()
    if (!existsSync(storagePath)) {
      await mkdir(storagePath, { recursive: true })
    }
  }

  /**
   * The `filename` now carries the workspace prefix (`acme/1234.webp`),
   * so the write needs the environment folder; without this `writeFile`
   * fails with ENOENT on the first upload of a new workspace.
   */
  private async ensureFileDirectory(filename: string): Promise<void> {
    const directory = dirname(this.config.localFilePath(filename))
    if (!existsSync(directory)) {
      await mkdir(directory, { recursive: true })
    }
  }

  async delete(filename: string): Promise<void> {
    try {
      await unlink(this.config.localFilePath(filename))
    } catch (error) {
      // Already gone is the fact "deleted", the same answer S3 gives.
      if (this.isMissing(error)) return
      throw error
    }
  }

  async exists(filename: string): Promise<boolean> {
    try {
      await access(this.config.localFilePath(filename))
      return true
    } catch (error) {
      if (this.isMissing(error)) return false
      throw error
    }
  }

  /** The path (or a directory on it) does not exist. */
  private isMissing(error: unknown): boolean {
    const code: unknown = Reflect.get(Object(error), 'code')
    return code === 'ENOENT' || code === 'ENOTDIR'
  }

  async read(filename: string): Promise<StorageReadResponse> {
    const path = this.config.localFilePath(filename)
    const stats = await stat(path)
    return {
      stream: createReadStream(path),
      size: stats.size,
      mimetype: 'application/octet-stream',
      etag: `"${stats.mtimeMs.toString(36)}-${stats.size.toString(36)}"`,
      lastModified: stats.mtime,
    }
  }

  async writeRaw(
    filename: string,
    body: Buffer,

    _mimetype: string,
  ): Promise<StorageWriteRawResponse> {
    await this.ensureReady()
    // Migration between drivers copies the file with the original `filename`, which already
    // brings the workspace prefix; the folder may not exist on this driver.
    await this.ensureFileDirectory(filename)
    const path = this.config.localFilePath(filename)
    await writeFile(path, body)
    const stats = await stat(path)
    return { size: stats.size }
  }

  async writeStream(
    filename: string,
    body: Readable,
    _mimetype: string,
    _size: number,
  ): Promise<StorageWriteRawResponse> {
    await this.ensureReady()
    await this.ensureFileDirectory(filename)
    const path = this.config.localFilePath(filename)
    await pipeline(body, createWriteStream(path))
    const stats = await stat(path)
    return { size: stats.size }
  }

  /**
   * The local driver always opens an upload, even for a single-part file.
   * The alternative would be a second route that receives the whole file — another
   * write path, with another signature and another error handling, to
   * save a `rename`.
   */
  async initiateMultipartUpload(
    _input: StorageInitiateMultipartInput,
  ): Promise<{ uploadId: string | null }> {
    const uploadId = randomBytes(16).toString('hex')
    await mkdir(this.config.localUploadPath(uploadId), { recursive: true })
    return { uploadId }
  }

  /**
   * A null `uploadId` is a simple upload — an S3 thing, which skips the multipart
   * when the file fits in one part. This driver always opens an upload
   * (`initiateMultipartUpload` never returns null), so null here is a
   * reference of another target, not a case to handle in four different
   * ways: it was `throw` in two methods, `[]` in a third and deleting the
   * final file in a fourth.
   */
  private requireUploadId(
    input: StorageMultipartRef,
    operation: string,
  ): string {
    if (input.uploadId === null) {
      throw new Error(
        `[Storage Local] ${operation}: upload sem uploadId (${input.filename})`,
      )
    }

    return input.uploadId
  }

  generatePresignedUploadUrls(
    input: StoragePresignedUploadInput,
  ): Promise<StoragePresignedPart[]> {
    const uploadId = this.requireUploadId(input, 'assinar partes')

    // The part size goes into the signature, as in S3: `receive-part`
    // refuses a body whose `Content-Length` differs (`backend.md` §5.4).
    const parts = input.parts.map((part) => ({
      partNumber: part.partNumber,
      url: this.config.signedUrl({
        path: `/storage/uploads/${uploadId}/parts/${part.partNumber}`,
        // The caller sets the lifetime (the contract's `UPLOAD_URL_TTL_SECONDS`),
        // as in the S3 driver.
        expiresIn: input.expiresIn,
        query: { size: String(part.size) },
      }),
      headers: { 'Content-Type': 'application/octet-stream' },
    }))
    return Promise.resolve(parts)
  }

  async receiveUploadPart(
    input: StorageReceivePartInput,
  ): Promise<StoragePart> {
    const directory = this.config.localUploadPath(input.uploadId)
    if (!existsSync(directory)) {
      throw new Error(`[Storage Local] Upload ${input.uploadId} não existe`)
    }

    // Single use. The part URL is valid for 12h and carried nothing that spent it:
    // one could resend the same part as many times as wanted, each time
    // rewriting the file. Whoever resumes asks `GET /files/:_id/parts` only for the
    // missing parts, so resending an already received one is a path outside the
    // flow -- and its ETag stays available in that listing.
    if (await this.hasPart(directory, input.partNumber)) {
      throw new Error(`[Storage Local] Parte ${input.partNumber} já recebida`)
    }

    const slot = `${input.uploadId}:${input.partNumber}`
    if (this.inFlight.has(slot)) {
      throw new Error(
        `[Storage Local] Parte ${input.partNumber} já está sendo recebida`,
      )
    }
    this.inFlight.add(slot)
    try {
      return await this.writePart(directory, input)
    } finally {
      this.inFlight.delete(slot)
    }
  }

  private async writePart(
    directory: string,
    input: StorageReceivePartInput,
  ): Promise<StoragePart> {
    // Writes with a provisional name: the md5 is only known at the end of the stream, and the
    // final name carries it. The name is unique per request: with the fixed
    // `N.writing`, two in-flight PUTs of the same part (browser retry before
    // the first finished) wrote to the same file, interleaving bytes,
    // and the stored part matched the ETag of neither of the two.
    const temporary = join(
      directory,
      `${input.partNumber}.${randomBytes(8).toString('hex')}.writing`,
    )
    const hash = createHash('md5')
    let received = 0

    // The hash goes in as a transform in the middle of the pipeline, not as a `data`
    // listener: registering the listener puts the stream in flowing mode before
    // `pipeline` wires the target, and the first chunks are lost. The cap is
    // checked here for the same reason: it is the only point every byte
    // goes through before touching the disk.
    const tap = new Transform({
      transform(chunk: Buffer, _encoding, callback): void {
        received += chunk.length
        if (received > MAX_PART_BYTES) {
          callback(
            new Error(
              `[Storage Local] Parte ${input.partNumber} excede ${MAX_PART_BYTES} bytes`,
            ),
          )
          return
        }

        hash.update(chunk)
        callback(null, chunk)
      },
    })

    try {
      await pipeline(input.body, tap, createWriteStream(temporary))
    } catch (error) {
      // Without this the refused piece stays taking disk space with the provisional name,
      // and nobody looks at it again.
      await rm(temporary, { force: true })
      throw error
    }

    const eTag = hash.digest('hex')
    const { size } = await stat(temporary)

    // The concurrent one may have finished first: the part stays its, and
    // this one leaves, instead of the directory ending up with two parts with the same
    // number.
    if (await this.hasPart(directory, input.partNumber)) {
      await rm(temporary, { force: true })
      throw new Error(`[Storage Local] Parte ${input.partNumber} já recebida`)
    }

    await rename(temporary, join(directory, `${input.partNumber}.${eTag}.part`))

    return { partNumber: input.partNumber, eTag, size }
  }

  /** Is there already a part written with this number? */
  private async hasPart(
    directory: string,
    partNumber: number,
  ): Promise<boolean> {
    for (const entry of await readdir(directory)) {
      const match = PART_FILE_PATTERN.exec(entry)
      if (!match) continue
      if (Number(match[1]) === partNumber) return true
    }

    return false
  }

  async listParts(input: StorageMultipartRef): Promise<StoragePart[]> {
    const directory = this.config.localUploadPath(
      this.requireUploadId(input, 'listar partes'),
    )
    if (!existsSync(directory)) return []

    const parts: StoragePart[] = []

    for (const entry of await readdir(directory)) {
      const match = PART_FILE_PATTERN.exec(entry)
      if (!match) continue

      const [, partNumber, eTag] = match
      if (!partNumber || !eTag) continue

      const { size } = await stat(join(directory, entry))
      parts.push({ partNumber: Number(partNumber), eTag, size })
    }

    return parts.sort((a, b) => a.partNumber - b.partNumber)
  }

  async completeMultipartUpload(
    input: StorageCompleteMultipartInput,
  ): Promise<{ size: number }> {
    const directory = this.config.localUploadPath(
      this.requireUploadId(input, 'concluir upload'),
    )
    const stored = await this.listParts(input)
    const expected = [...input.parts].sort(
      (a, b) => a.partNumber - b.partNumber,
    )

    for (const part of expected) {
      const match = stored.find((item) => item.partNumber === part.partNumber)
      if (!match) {
        throw new Error(`[Storage Local] Parte ${part.partNumber} não recebida`)
      }
      if (match.eTag !== part.eTag) {
        throw new Error(`[Storage Local] Parte ${part.partNumber} corrompida`)
      }
    }

    await this.ensureReady()
    await this.ensureFileDirectory(input.filename)

    const destination = this.config.localFilePath(input.filename)

    // A single `pipeline` over a generator that walks the parts in order:
    // chaining one `pipeline` per part with `end: false` would let `stat`
    // run before the flush of the last write.
    async function* concatenated(): AsyncGenerator<Buffer> {
      for (const part of expected) {
        const source = join(directory, `${part.partNumber}.${part.eTag}.part`)
        yield* createReadStream(source)
      }
    }

    await pipeline(concatenated(), createWriteStream(destination))
    await rm(directory, { recursive: true, force: true })

    const { size } = await stat(destination)
    return { size }
  }

  async abortMultipartUpload(input: StorageMultipartRef): Promise<void> {
    await rm(
      this.config.localUploadPath(this.requireUploadId(input, 'abortar')),
      {
        recursive: true,
        force: true,
      },
    )
  }

  generatePresignedDownloadUrl(
    input: StoragePresignedDownloadInput,
  ): Promise<string> {
    const query: Record<string, string> = {}
    if (input.download) query.download = '1'

    return Promise.resolve(
      this.config.signedUrl({
        path: `/storage/${input.filename}`,
        expiresIn: input.expiresIn,
        query,
        stable: true,
      }),
    )
  }

  async generatePresignedDownloadUrls(
    inputs: StoragePresignedDownloadInput[],
  ): Promise<string[]> {
    // Signing here is a local HMAC, without going to the database nor the network: the batch does not
    // need any shared preparation.
    return Promise.all(
      inputs.map((input) => this.generatePresignedDownloadUrl(input)),
    )
  }
}
