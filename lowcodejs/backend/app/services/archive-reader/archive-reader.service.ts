import {
  left,
  right,
  ArchiveEntries,
  ROW_FILE_BATCH_MAX_FILES,
} from '@lowcodejs/shared'
import type {
  Either,
  ArchiveEntryRefusal,
  ArchiveOpenRefusal,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import JSZip from 'jszip'

import { logger } from '#core/logger'

/** A useful entry of the compressed file. Directories and junk are already out. */
export type ArchiveEntry = {
  /** Full path inside the `.zip`, as the file stores it. */
  readonly path: string
  /** File name, without a path component. */
  readonly name: string
}

/**
 * An open `.zip`: the list of entries, and on-demand reading.
 *
 * Opening is explicit, not hidden in each call, because parsing the
 * file is costly. With a loose `list()` + `extract()` API, a batch of 500
 * files would reopen the same buffer of up to 100 MB 500 times.
 */
export type OpenArchive = {
  /** The useful entries, flattened. Reading this does **not** decompress anything. */
  entries: ArchiveEntry[]

  /**
   * The content of an entry, with a cap.
   *
   * Refuses past `maxBytes` **during** the read, not before: the uncompressed
   * size declared in the `.zip` header is written by whoever built the
   * file, that is, it is attacker input. An accumulator over the stream holds
   * even with a lying header, and does not keep the whole entry in memory
   * before deciding.
   */
  read(
    path: string,
    maxBytes: number,
  ): Promise<Either<ArchiveEntryRefusal, Buffer>>
}

/**
 * What the `jszip` `nodeStream()` actually delivers.
 *
 * The `.d.ts` promises `NodeJS.ReadableStream`, but at runtime it is a
 * `readable-stream` v2 -- without `Symbol.asyncIterator` and without `destroy`. Declaring
 * only what is used avoids both an `as` and the illusion that it can be iterated.
 */
type NodeStreamV2 = {
  on(event: 'data', handler: (chunk: string | Buffer) => void): unknown
  on(event: 'end', handler: () => void): unknown
  on(event: 'error', handler: (error: Error) => void): unknown
  pause(): unknown
}

/** Signature of a zip central directory record. */
const CENTRAL_RECORD_SIGNATURE = Buffer.from([0x50, 0x4b, 0x01, 0x02])

/**
 * Cap of raw records before opening the index. 4x slack over the useful files
 * cap: a macOS zip doubles each file with `__MACOSX/._nome`, and
 * each folder is one more record.
 */
const MAX_RAW_RECORDS = ROW_FILE_BATCH_MAX_FILES * 4

/**
 * Reading `.zip` with `jszip`.
 *
 * **`jszip`, not `unzipper`**, even though both come installed by
 * `exceljs`: `exceljs` pins `unzipper` at 0.10.x and the current line is 0.12,
 * so declaring it directly would install a second copy. `jszip` is at
 * 3.10.1, which **is** the current line, has a promise API (no callback to
 * promisify, rule 7) and ships its own types.
 *
 * Its `.d.ts` warns, on `JSZipObject` itself, that the entry name may
 * contain `..` -- zip-slip. Here nothing is written to a path derived from the name (the
 * Storage key comes from `StorageConfigService.buildKey`), and what becomes a title
 * goes through `ArchiveEntries.defaultTitle`, which discards the path.
 */
@Service()
export default class ArchiveReaderService {
  async open(
    archive: Buffer,
  ): Promise<Either<ArchiveOpenRefusal, OpenArchive>> {
    // `loadAsync` builds one object per central directory record before
    // any count. The records are counted in the bytes first, with
    // slack for directories and Finder junk, which do not go into the exact cap
    // checked below.
    const records = this.countCentralRecords(archive, MAX_RAW_RECORDS)
    if (records > MAX_RAW_RECORDS) {
      return left({ code: 'ARCHIVE_TOO_MANY_FILES', count: records })
    }

    const zip = await this.load(archive)
    if (!zip) return left({ code: 'ARCHIVE_INVALID' })

    const entries: ArchiveEntry[] = []

    for (const [path, file] of Object.entries(zip.files)) {
      if (file.dir) continue
      if (ArchiveEntries.isIgnored(path)) continue

      const segments = path.split('/')
      const name = segments[segments.length - 1] ?? path

      entries.push({ path, name })
    }

    if (entries.length === 0) return left({ code: 'ARCHIVE_EMPTY' })

    if (entries.length > ROW_FILE_BATCH_MAX_FILES) {
      return left({ code: 'ARCHIVE_TOO_MANY_FILES', count: entries.length })
    }

    return right({
      entries,
      read: async (
        path: string,
        maxBytes: number,
      ): Promise<Either<ArchiveEntryRefusal, Buffer>> => {
        const file = zip.file(path)

        if (!file) return left({ code: 'ARCHIVE_ENTRY_NOT_FOUND', path })

        return this.readWithCeiling(file.nodeStream(), maxBytes, path)
      },
    })
  }

  /**
   * How many central directory record signatures (`PK\x01\x02`) the
   * buffer has, stopping at `stopAt + 1`. It is a cap, not an exact count: `jszip`
   * only reads a record that starts with this signature, so it never builds more
   * objects than this. Without decoding anything, just `indexOf`.
   */
  private countCentralRecords(archive: Buffer, stopAt: number): number {
    let count = 0
    let at = archive.indexOf(CENTRAL_RECORD_SIGNATURE)
    while (at !== -1 && count <= stopAt) {
      count++
      at = archive.indexOf(
        CENTRAL_RECORD_SIGNATURE,
        at + CENTRAL_RECORD_SIGNATURE.length,
      )
    }
    return count
  }

  /**
   * The parsed `.zip`, or `null` when `jszip` refuses the buffer. The jszip
   * message is in English and talks about file signature -- not what someone who
   * uploaded a renamed `.rar` needs to read.
   */
  private async load(archive: Buffer): Promise<JSZip | null> {
    try {
      return await JSZip.loadAsync(archive)
    } catch {
      return null
    }
  }

  /**
   * Reads the stream adding up byte by byte and stops at the cap.
   *
   * It is the zip-bomb guard, and it is an accumulator on purpose: the
   * header `uncompressedSize` is written by whoever built the `.zip`.
   *
   * **By event, not `for await`.** The `jszip` `nodeStream()` is a
   * `readable-stream` **v2** (its direct dependency), and `Symbol.asyncIterator`
   * only came in v3 -- iterating with `for await` raises "stream is not async
   * iterable" at runtime, and neither `tsc` nor `lint` catch it, because the `.d.ts`
   * promises `NodeJS.ReadableStream`. That is how this defect showed up: by
   * script against the fixture, not by static checking.
   *
   * `async('nodebuffer')` would be shorter and would not do: it decompresses the
   * whole entry in memory **before** giving any chance to measure, which is
   * exactly what a zip-bomb wants.
   */
  private readWithCeiling(
    stream: NodeStreamV2,
    maxBytes: number,
    path: string,
  ): Promise<Either<ArchiveEntryRefusal, Buffer>> {
    return new Promise<Either<ArchiveEntryRefusal, Buffer>>((resolve) => {
      const chunks: Array<Buffer> = []
      let total = 0
      let settled = false

      const fail = (code: ArchiveEntryRefusal['code']): void => {
        if (settled) return
        settled = true
        // `destroy` does not exist in v2; `pause` interrupts the flow, and `settled`
        // ensures an in-flight `data` does not resolve after the refusal.
        stream.pause()
        resolve(left({ code, path }))
      }

      stream.on('data', (chunk: string | Buffer) => {
        if (settled) return

        let buffer: Buffer
        if (typeof chunk === 'string') {
          buffer = Buffer.from(chunk)
        } else {
          buffer = chunk
        }

        total += buffer.length

        if (total > maxBytes) {
          fail('ARCHIVE_ENTRY_TOO_LARGE')
          return
        }

        chunks.push(buffer)
      })

      stream.on('error', (error: Error) => {
        // The cause does not go into the refusal (it is not any form field): it goes
        // to the log.
        logger.error({ err: error }, `[row/file-batch][archive][${path}]`)
        fail('ARCHIVE_ENTRY_UNREADABLE')
      })

      stream.on('end', () => {
        if (settled) return
        settled = true
        resolve(right(Buffer.concat(chunks)))
      })
    })
  }
}
