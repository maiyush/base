/**
 * File batch: the session that turns N files (loose, a folder or a
 * `.zip`) into N records of a table that **already exists**.
 *
 * A record type used by both sides (`architecture.md` §9).
 *
 * Modeled on `table-import.ts`, with two differences worth noting:
 * there is no `step` (the job has a single stage, not three), and the entry carries its
 * own title -- a parallel array of titles would silently break the day
 * an entry was removed between the analysis and the commit.
 */

import { JOB_STATUS } from './common.js'
import type { Base, JobCounters, ValueOf } from './common.js'
import type { Merge } from '../merge.js'

/**
 * The batch ceiling, checked **in the handler** and in the runner.
 *
 * A route `bodyLimit` does not reach a multipart part -- the parser's only ceiling is
 * the global 200 MB one of `start/kernel.ts`. These two values are the business
 * rule, and they live here because the validator, the file reader and the route need the
 * same source.
 */
export const ROW_FILE_BATCH_MAX_FILES = 500
export const ROW_FILE_BATCH_MAX_BYTES = 100 * 1024 * 1024

/**
 * **Aggregate** ceiling of what comes out of a `.zip`, adding up every entry.
 *
 * The per-entry ceiling alone is not a zip-bomb guard: a 100 MB `.zip` with
 * 500 entries of 99 MB uncompressed each passes every per-entry check
 * and writes ~50 GB into storage. Ten times the file ceiling is
 * ample room for content that compresses well (text reaches 10:1) and short for a
 * bomb, which goes past 1000:1.
 */
export const ROW_FILE_BATCH_MAX_EXTRACTED_BYTES = 10 * ROW_FILE_BATCH_MAX_BYTES

/**
 * ZIP only.
 *
 * RAR, 7z and BZ2 would require an external binary in the four Dockerfiles (`p7zip`,
 * `unrar`), and `unrar` has a restrictive license. The `jszip` that reads this format was already
 * installed, brought in by `exceljs`.
 */
export const ROW_FILE_BATCH_ARCHIVE_EXTENSION = 'zip'

/**
 * `PENDING`: session created; no commit yet. `PARTIAL`: at least one
 * file became a record, and at least one failed.
 */
export const ROW_FILE_BATCH_STATUS = JOB_STATUS

export type TRowFileBatchStatus = ValueOf<typeof ROW_FILE_BATCH_STATUS>

/**
 * A file of the batch.
 *
 * `path` and `storage` are mutually exclusive and that is what joins the two
 * transport paths in a single document:
 *
 * - **ZIP** -- the binary is still inside the compressed file, so the
 *   entry keeps the entry's `path` and the batch's `storage` is the whole `.zip`.
 *   Whoever decompresses is the worker.
 * - **Loose file or folder** -- the binary already went up through the presigned multipart
 *   the repository already had, so the entry already points to a Storage document and
 *   `path` is null.
 */
export type RowFileBatchEntry = {
  /** Path inside the `.zip`. Null on the presigned path. */
  path: string | null
  /** A Storage document already written. Null while the binary lives in the `.zip`. */
  storage: string | null
  /** File name, with extension, already without a path component. */
  name: string
  /**
   * The record title. It is born from the name without the extension and the user edits it in the modal.
   *
   * It lives in the entry, and not in a parallel array: removing a row from the batch
   * would misalign two arrays without any error.
   */
  title: string
}

/**
 * A file that did not become a record. The field is called `failures`, not `errors`:
 * the name stayed from the Mongoose era, when `errors` was a reserved pathname,
 * and renaming the written field is not worth the migration.
 */
export type RowFileBatchFailure = {
  name: string
  reason: string
}

export type RowFileBatchCounters = JobCounters

export type RowFileBatch = Merge<
  Base,
  {
    /** Id of the destination table. It already exists -- this batch only creates records. */
    table: string
    /** The raw `.zip` as a Storage document. Null on the presigned path. */
    archiveStorage: string | null
    entries: RowFileBatchEntry[]
    /** The text field that receives the title. Decided on commit. */
    titleFieldId: string | null
    /** The `FILE` field that receives the attachment. Decided on commit. */
    fileFieldId: string | null
    /**
     * The CATEGORY that gets `categoryIds` on every row of the batch: the
     * folder open when the files were dropped on the Documents layout. Null
     * outside it.
     */
    categoryFieldId: string | null
    categoryIds: string[]
    /** Comes from the JWT, never from the request body. */
    owner: string
    status: TRowFileBatchStatus
    /** Filled on commit. It is also what makes the commit idempotent. */
    jobId: string | null
    /**
     * The `Idempotency-Key` of the loose-files commit: with the owner, it is unique, and a
     * repeated key answers the same job. Null when the client sent none.
     */
    idempotencyKey: string | null
    counters: RowFileBatchCounters
    failures: RowFileBatchFailure[]
    committedAt: Date | null
  }
>

/** The entries of a batch `.zip`: which one goes in and with which title. */
export class ArchiveEntries {
  /**
   * The default title of a file: the name without the extension, and without a path
   * component.
   *
   * Dropping the path **is the zip-slip guard on the display side**: the
   * `jszip` `.d.ts` itself warns that the entry name may contain `..`.
   * Here nothing is written to a path derived from the name (the key comes from
   * `StorageConfigService.buildKey`), but what becomes a title must be only the
   * name.
   */
  static defaultTitle(rawName: string): string {
    const segments = rawName.split('/')
    const base = segments[segments.length - 1] ?? rawName
    const dot = base.lastIndexOf('.')
    if (dot <= 0) return base
    return base.slice(0, dot)
  }

  /**
   * A compressed file entry this batch ignores.
   *
   * A directory is not a file; `__MACOSX/` is the junk Finder packs along;
   * and a dotfile is tool configuration, not a user attachment.
   */
  static isIgnored(path: string): boolean {
    if (path.endsWith('/')) return true
    if (path.startsWith('__MACOSX/')) return true
    if (path.includes('/__MACOSX/')) return true

    const segments = path.split('/')
    const base = segments[segments.length - 1] ?? ''
    if (base.length === 0) return true
    if (base.startsWith('.')) return true

    return false
  }
}

/** Why the `.zip` does not open as a batch. A fact; whoever calls writes the error. */
export type ArchiveOpenRefusal =
  | { readonly code: 'ARCHIVE_INVALID' }
  | { readonly code: 'ARCHIVE_EMPTY' }
  | { readonly code: 'ARCHIVE_TOO_MANY_FILES'; readonly count: number }

/** Why an entry of the `.zip` was not read. */
export type ArchiveEntryRefusal = {
  readonly code:
    | 'ARCHIVE_ENTRY_NOT_FOUND'
    | 'ARCHIVE_ENTRY_TOO_LARGE'
    | 'ARCHIVE_ENTRY_UNREADABLE'
  readonly path: string
}
