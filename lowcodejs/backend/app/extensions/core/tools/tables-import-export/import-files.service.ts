import {
  ROW_FILE_BATCH_MAX_BYTES,
  STORAGE_OPTIMIZATION,
} from '@lowcodejs/shared'
import type { JsonObject, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import ImportPackageReaderService from '#extensions/core/tools/tables-import-export/import-package-reader.service'
import { archiveOpenException } from '#features/workspace/file-batches/_shared.file-batch-refusal'
import ArchiveReaderService from '#services/archive-reader/archive-reader.service'
import type { OpenArchive } from '#services/archive-reader/archive-reader.service'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageContentService, {
  CONTENT_SNIFF_BYTES,
} from '#services/storage-content/storage-content.service'
import { StorageOptimizationQueueContract } from '#services/storage-optimization-queue/storage-optimization-queue.contract'

import {
  EXPORT_FILES_MAX_BYTES,
  EXPORT_FILES_MAX_COUNT,
  EXPORT_MANIFEST_ENTRY,
  EXPORT_PACKAGE_ENTRY,
} from './export-files.service'

/** The `pacote.json` is text: the ceiling is the JSON route body's. */
const PACKAGE_MAX_BYTES = 50 * 1024 * 1024

/** The content of the export zip: the JSON package and what the attachments became. */
export type ImportArchive = {
  /** `pacote.json`, parsed; the same `fileContent` of the JSON route. */
  fileContent: JsonObject
  /** Ids of the storages written from the zip, to undo if the import fails. */
  storageIds: string[]
  /** Attachments linked back to a row (or group item) of the package. */
  restored: number
  /** Manifest attachments that did not come back: no binary in the zip, missing row or content that does not match. */
  skipped: number
}

/**
 * Reads the zip of `POST /tools/export-table/archive` and returns the package
 * with the attachments back in the rows: each binary becomes a new storage of
 * the actor, and its id goes into the FILE field of the row (or group item)
 * that the `arquivos.json` manifest points to. The import then follows the same
 * path of the JSON route.
 *
 * The zip comes from the user: the manifest and the package are parsed here, at
 * the boundary, and everything else reads what survived the check.
 */
@Service()
export default class ImportFilesService {
  constructor(
    private readonly archives: ArchiveReaderService,
    private readonly packageReader: ImportPackageReaderService,
    private readonly storage: StorageContract,
    private readonly storageConfig: StorageConfigContract,
    private readonly content: StorageContentService,
    private readonly optimization: StorageOptimizationQueueContract,
  ) {}

  async open(input: {
    archive: Buffer
    actorUserId: string
    t: Translate
  }): Promise<Either<HTTPException, ImportArchive>> {
    const { t } = input
    const opened = await this.archives.open(input.archive)
    if (opened.isLeft()) return left(archiveOpenException(t, opened.value))
    const archive = opened.value

    const fileContent = await this.readJson(archive, EXPORT_PACKAGE_ENTRY)
    if (!fileContent) {
      return left(
        HTTPException.BadRequest(
          t({
            key: 'ext_core.import_archive_package_invalid',
            params: { entry: EXPORT_PACKAGE_ENTRY },
          }),
          'IMPORT_ARCHIVE_PACKAGE_INVALID',
        ),
      )
    }

    // An export zip with no attachment still imports: there is just nothing to relink.
    const manifest = await this.readJson(archive, EXPORT_MANIFEST_ENTRY)
    const files = this.packageReader.manifestFiles(manifest)
    if (files.length > EXPORT_FILES_MAX_COUNT) {
      return left(this.limitExceeded(t))
    }

    const rows = this.packageReader.rowsBySlug(fileContent)
    const storageIds: string[] = []
    let skipped = 0
    let extracted = 0

    try {
      for (const file of files) {
        const owner = this.packageReader.attachmentOwner(rows, file)
        if (!owner) {
          skipped++
          continue
        }

        const read = await archive.read(file.path, ROW_FILE_BATCH_MAX_BYTES)
        if (read.isLeft()) {
          skipped++
          continue
        }
        const buffer = read.value

        // The per-entry ceiling is not a zip-bomb guard by itself; the accumulator closes it.
        extracted += buffer.length
        if (extracted > EXPORT_FILES_MAX_BYTES) {
          await this.discard(storageIds)
          return left(this.limitExceeded(t))
        }

        // The same check of `POST /files/:_id/complete`: a `.png` with SVG
        // bytes does not become an attachment just because it came in a zip.
        const matches = await this.content.matchesDeclared({
          head: buffer.subarray(0, CONTENT_SNIFF_BYTES),
          originalName: file.originalName,
        })
        if (!matches) {
          skipped++
          continue
        }

        const storageId = await this.save(
          buffer,
          file.originalName,
          input.actorUserId,
        )
        storageIds.push(storageId)
        this.packageReader.attachStorage(owner, file.fieldSlug, storageId)
      }
    } catch (error) {
      await this.discard(storageIds)
      throw error
    }

    return right({
      fileContent,
      storageIds,
      restored: storageIds.length,
      skipped,
    })
  }

  /** Deletes the storages `open` wrote; the import that failed leaves no orphan. */
  async discard(storageIds: ReadonlyArray<string>): Promise<void> {
    for (const storageId of storageIds) {
      await this.storage.destroyBufferQuietly(
        storageId,
        '[tools > import-table][archive-discard]',
      )
    }
  }

  /** Writes like the file batch: `PENDING` only for an optimizable image, and the caller enqueues. */
  private async save(
    buffer: Buffer,
    originalName: string,
    ownerId: string,
  ): Promise<string> {
    const mimetype = this.storageConfig.mimetypeFor(originalName)
    const optimizable = this.storageConfig.isOptimizableImage(mimetype)

    let optimization: ValueOf<typeof STORAGE_OPTIMIZATION> =
      STORAGE_OPTIMIZATION.SKIPPED
    if (optimizable) optimization = STORAGE_OPTIMIZATION.PENDING

    const storageId = await this.storage.saveBuffer({
      buffer,
      originalName,
      mimetype,
      ownerId,
      optimization,
    })
    if (optimizable) await this.optimization.enqueue({ storageId })
    return storageId
  }

  private async readJson(
    archive: OpenArchive,
    path: string,
  ): Promise<JsonObject | null> {
    const read = await archive.read(path, PACKAGE_MAX_BYTES)
    if (read.isLeft()) return null
    return this.packageReader.parseJsonRecord(read.value.toString('utf8'), path)
  }

  private limitExceeded(t: Translate): HTTPException {
    return HTTPException.UnprocessableEntity(
      t({
        key: 'ext_core.import_files_limit_exceeded',
        params: {
          count: String(EXPORT_FILES_MAX_COUNT),
          megabytes: String(EXPORT_FILES_MAX_BYTES / 1024 / 1024),
        },
      }),
      'IMPORT_FILES_LIMIT_EXCEEDED',
    )
  }
}
