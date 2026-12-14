import { Readable } from 'node:stream'

import type { Storage } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import JSZip from 'jszip'

import type { Either } from '#core/either'
import { left, right } from '#core/either'
import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import HTTPException from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { StorageContract } from '#services/storage/storage.contract'

import type { ExportFileRef } from './export-table.types'

/** An attachment that goes into the zip, with the path it takes in there. */
export type ExportFileEntry = {
  ref: ExportFileRef
  path: string
  storage: Storage
}

/** An attachment that was left out: the binary is not in storage, or the record is not from a completed upload. */
export type ExportFileSkip = {
  ref: ExportFileRef
  reason: 'FILE_NOT_FOUND'
}

export type ExportFilesPlan = {
  entries: ExportFileEntry[]
  skipped: ExportFileSkip[]
  totalBytes: number
}

/**
 * Ceilings of the export with attached files. The zip is assembled as a stream, but the
 * server still reads each binary from storage: without a ceiling, a table with too many
 * attachments held the storage bandwidth and connection in a single request.
 */

/** How many files an export takes. */
export const EXPORT_FILES_MAX_COUNT = 2_000

/** Sum of the sizes of an export's files, in bytes. */
export const EXPORT_FILES_MAX_BYTES = 512 * 1024 * 1024

/** Root of the attachment folders inside the zip. */
export const EXPORT_FILES_DIR = 'arquivos'

/** The JSON package, the same one the export without files returns. */
export const EXPORT_PACKAGE_ENTRY = 'pacote.json'

/** The link between each zip attachment and the row and field it came from. */
export const EXPORT_MANIFEST_ENTRY = 'arquivos.json'

const MAX_NAME_LENGTH = 120

/** Characters Windows and `unzip` refuse in a name. */
const UNSAFE_CHARS = /[\\/:*?"<>|]/g

/** The text of a path segment inside the exported archive. */
class ExportPathText {
  /** Swaps for `_` the control ones (U+0000 to U+001F), which no filesystem accepts well. */
  private static readonly withoutControlChars = (value: string): string => {
    let out = ''
    for (const char of value) {
      if (char.charCodeAt(0) < 0x20) out += '_'
      else out += char
    }
    return out
  }

  /**
   * A segment of the path inside the zip. `originalName` is the name whoever uploaded
   * chose: without this cleanup, `../../x` or `a/b` left the directory on extraction.
   */
  static readonly safeSegment = (value: string, fallback: string): string => {
    const cleaned = ExportPathText.withoutControlChars(value.normalize('NFC'))
      .replace(UNSAFE_CHARS, '_')
      .replace(/^[.\s]+/, '')
      .trim()
    if (cleaned.length === 0) return fallback
    if (cleaned.length <= MAX_NAME_LENGTH) return cleaned
    const dot = cleaned.lastIndexOf('.')
    const hasExtension = dot > 0 && cleaned.length - dot <= 16
    if (!hasExtension) return cleaned.slice(0, MAX_NAME_LENGTH)
    const extension = cleaned.slice(dot)
    return cleaned.slice(0, MAX_NAME_LENGTH - extension.length) + extension
  }
}

/**
 * The zip of the export with files: the JSON package, the `arquivos.json` that links each
 * attachment to the row and field it came from, and the storage binaries.
 */
@Service()
export default class ExportFilesService {
  constructor(
    private readonly storages: StorageRepository,
    private readonly storage: StorageContract,
  ) {}

  /**
   * Resolves the record and the path of each cited attachment, and applies the quantity
   * and size ceilings. Refuses (`EXPORT_FILES_LIMIT_EXCEEDED`) before
   * reading any binary.
   *
   * The caller only cites ids of rows the actor already reads (the export applies the row
   * guard and the hidden-field projection first), so the file owner does not
   * restrict: it is the same scope with which the row delivers the attachment.
   */
  async plan(
    t: Translate,
    refs: ReadonlyArray<ExportFileRef>,
  ): Promise<Either<HTTPException, ExportFilesPlan>> {
    if (refs.length > EXPORT_FILES_MAX_COUNT) {
      return left(this.limitExceeded(t))
    }

    const entries: ExportFileEntry[] = []
    const skipped: ExportFileSkip[] = []
    const used = new Set<string>()
    const found = new Map<string, Storage | null>()
    let totalBytes = 0

    for (const ref of refs) {
      let storage = found.get(ref.storageId)
      if (storage === undefined) {
        storage = await this.lookup(ref.storageId)
        found.set(ref.storageId, storage)
      }
      if (!storage) {
        skipped.push({ ref, reason: 'FILE_NOT_FOUND' })
        continue
      }

      totalBytes += storage.size
      if (totalBytes > EXPORT_FILES_MAX_BYTES) {
        return left(this.limitExceeded(t))
      }

      entries.push({ ref, path: this.pathFor(ref, storage, used), storage })
    }

    return right({ entries, skipped, totalBytes })
  }

  /**
   * The zip as a stream. Each binary only opens when its turn comes, so the
   * memory does not grow with the number of files.
   */
  archive(input: { packageJson: string; plan: ExportFilesPlan }): Readable {
    const { packageJson, plan } = input
    const zip = new JSZip()

    zip.file(EXPORT_PACKAGE_ENTRY, packageJson, {
      compression: 'DEFLATE',
      createFolders: false,
    })
    zip.file(EXPORT_MANIFEST_ENTRY, this.manifest(plan), {
      compression: 'DEFLATE',
      createFolders: false,
    })
    // `STORE`: an attachment is almost always an image, a PDF or an already compressed package.
    for (const entry of plan.entries) {
      zip.file(entry.path, this.lazyBinary(entry.storage), {
        compression: 'STORE',
        createFolders: false,
      })
    }

    // The jszip stream is the old `readable-stream` one, without an async iterator:
    // `wrap` delivers it as a Node `Readable`, with backpressure.
    return new Readable().wrap(
      zip.generateNodeStream({ streamFiles: true, type: 'nodebuffer' }),
    )
  }

  /** A completed upload record whose binary exists in its driver. */
  private async lookup(id: string): Promise<Storage | null> {
    const document = await this.storages.findUploaded({ id, owner: null })
    if (!document) return null
    const present = await this.storage
      .forDriver(document.location)
      .exists(document.filename)
    if (!present) return null
    return document
  }

  /** `arquivos/<table>/<row>/[<group item>/]<field>/<name>`, without repeating a path. */
  private pathFor(
    ref: ExportFileRef,
    storage: Storage,
    used: Set<string>,
  ): string {
    const segments = [
      EXPORT_FILES_DIR,
      ExportPathText.safeSegment(ref.tableSlug, '_'),
      ExportPathText.safeSegment(ref.rowId, '_'),
    ]
    if (ref.groupItem !== undefined) {
      segments.push(ExportPathText.safeSegment(ref.groupItem, '_'))
    }
    segments.push(ExportPathText.safeSegment(ref.fieldSlug, '_'))
    const directory = segments.join('/')
    const name = ExportPathText.safeSegment(storage.originalName, 'arquivo')

    let path = `${directory}/${name}`
    for (let copy = 2; used.has(path); copy++) {
      path = `${directory}/${copy}-${name}`
    }
    used.add(path)
    return path
  }

  private manifest(plan: ExportFilesPlan): string {
    return JSON.stringify(
      {
        version: '1.0',
        package: EXPORT_PACKAGE_ENTRY,
        files: plan.entries.map((entry) => ({
          ...entry.ref,
          path: entry.path,
          originalName: entry.storage.originalName,
          mimetype: entry.storage.mimetype,
          size: entry.storage.size,
        })),
        skipped: plan.skipped.map((skip) => ({
          ...skip.ref,
          reason: skip.reason,
        })),
      },
      null,
      2,
    )
  }

  /**
   * The generator only runs when jszip consumes the first chunk: the binary does not
   * open before its turn. A read failure halfway brings the stream down, and the
   * client gets a truncated zip instead of an incomplete one that looks whole.
   */
  private lazyBinary(storage: Storage): Readable {
    const driver = this.storage.forDriver(storage.location)
    return Readable.from(
      (async function* (): AsyncGenerator<Uint8Array, void> {
        try {
          const file = await driver.read(storage.filename)
          for await (const chunk of file.stream) yield chunk
        } catch (error) {
          logger.error(
            { err: error, storageId: storage._id },
            '[tools > export-table][file-read]',
          )
          throw error
        }
      })(),
      { objectMode: false },
    )
  }

  private limitExceeded(t: Translate): HTTPException {
    return HTTPException.UnprocessableEntity(
      t({
        key: 'ext_core.export_files_limit_exceeded',
        params: {
          exportFilesMaxCount: String(EXPORT_FILES_MAX_COUNT),
          value: String(EXPORT_FILES_MAX_BYTES / 1024 / 1024),
        },
      }),
      'EXPORT_FILES_LIMIT_EXCEEDED',
    )
  }
}
