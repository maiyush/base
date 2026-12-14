import {
  CategoryTree,
  FIELD_TYPE,
  STORAGE_OPTIMIZATION,
  ROW_FILE_BATCH_MAX_BYTES,
  ROW_FILE_BATCH_MAX_FILES,
  ROW_FILE_BATCH_MAX_EXTRACTED_BYTES,
} from '@lowcodejs/shared'
import type {
  ArchiveEntryRefusal,
  ArchiveOpenRefusal,
  Field,
  RowFileBatchEntry,
  RowFileBatchFailure,
  Table,
  RowPayload,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale, Message, MessageKey } from '#core/i18n'
import { logger } from '#core/logger'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import { TableRepository } from '#repositories/table/table.repository'
import ArchiveReaderService from '#services/archive-reader/archive-reader.service'
import { type OpenArchive } from '#services/archive-reader/archive-reader.service'
import I18nService from '#services/i18n/i18n.service'
import { JobFailure } from '#services/queue-worker/queue-worker.service'
import RowService from '#services/row/row.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import type { GuardEvalContext } from '#services/row-access-guard/row-access-guard.service'
import RowBulkWriteService from '#services/row-bulk-write/row-bulk-write.service'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import { StorageOptimizationQueueContract } from '#services/storage-optimization-queue/storage-optimization-queue.contract'

export type FileBatchRunResult = {
  tableSlug: string
  created: number
  failed: number
  total: number
  failures: RowFileBatchFailure[]
}

export type FileBatchRunInput = {
  readonly batchId: string
  readonly actorUserId: string
  /** The owner language (`users.locale`): that of the report and of the refusal. */
  readonly locale: Locale
  /** Called every N files and at the end. The worker takes it to the socket. */
  readonly onProgress: (
    processed: number,
    errors: number,
    total: number,
  ) => void
}

/** Every how many files the progress goes out. */
const PROGRESS_INTERVAL = 5

/**
 * Cap of the stored report. The **count** of failures keeps going up after
 * it -- reporting 500 failures as 200 made the `file-import` user conclude
 * that 300 rows had gone in.
 */
const FAILURE_LIMIT = 500

/**
 * The batch execution: each file becomes a Storage document and a record.
 *
 * It lives outside the worker on purpose. The worker is plumbing -- queue, scope,
 * room, event --, and mixing the two things was what left the
 * `csv-import` worker with 330 lines without a testable entry point.
 */
@Service()
export default class FileBatchRunnerService {
  constructor(
    private readonly tables: TableRepository,
    private readonly archive: ArchiveReaderService,
    private readonly storage: StorageContract,
    private readonly storageConfig: StorageConfigContract,
    private readonly optimization: StorageOptimizationQueueContract,
    private readonly rowService: RowService,
    private readonly rowAccessGuard: RowAccessGuardService,
    private readonly bulkWrite: RowBulkWriteService,
    private readonly rowFileBatches: RowFileBatchRepository,
    private readonly i18n: I18nService,
  ) {}

  async run(input: FileBatchRunInput): Promise<FileBatchRunResult> {
    const t = this.i18n.translator(input.locale)
    const batch = await this.rowFileBatches.findActiveView(input.batchId)

    if (!batch) {
      throw new JobFailure(
        'row.file_batch_not_found',
        'ROW_FILE_BATCH_NOT_FOUND',
      )
    }

    const table = await this.tables.activeDetail(batch.table)
    if (!table) {
      throw new JobFailure('common.table_not_found', 'TABLE_NOT_FOUND')
    }

    const titleField = this.requireField(
      table,
      batch.titleFieldId,
      'row.job_title_field_not_found',
    )
    const fileField = this.requireField(
      table,
      batch.fileFieldId,
      'row.job_file_field_not_found',
    )
    const folder = FileBatchRunnerService.rowFolder(table.fields ?? [], batch)

    // The `.zip` is read from storage and **opened only once**. Reopening it per entry
    // would make 500 parses of the same buffer of up to 100 MB, and fetching it per entry
    // would be 500 storage reads.
    let archive: OpenArchive | null = null
    if (batch.archiveStorage) {
      const opened = await this.archive.open(
        await this.readArchive(batch.archiveStorage),
      )
      if (opened.isLeft()) {
        throw FileBatchRunnerService.archiveOpenFailure(opened.value)
      }
      archive = opened.value
    }

    const guardContext = await this.rowAccessGuard.resolveContext(
      input.actorUserId,
    )

    // Shared by all entries: it is what makes the cap belong to the **batch**.
    const extracted = { bytes: 0, aborted: false }

    /** `{ index, storage }` of what the `.zip` generated, to write back. */
    const persisted: Array<{ index: number; storage: string }> = []

    const failures: RowFileBatchFailure[] = []
    let created = 0
    let failed = 0

    const total = batch.entries.length

    for (const [index, entry] of batch.entries.entries()) {
      try {
        const storageId = await this.createRow({
          table,
          entry,
          archive,
          titleField,
          fileField,
          folder,
          extracted,
          guardContext,
          actorUserId: input.actorUserId,
          locale: input.locale,
        })
        created += 1

        // The id goes back to the document: without this, in a `.zip` batch that ends
        // `FAILED`, the sweep iterates entries with `storage: null` and does not
        // discard anything -- the stored attachments stay orphaned forever.
        if (!entry.storage && storageId) {
          persisted.push({ index, storage: storageId })
        }
      } catch (error) {
        failed += 1
        logger.error({ err: error }, '[row > file-batch][entry][error]')
        // The cap is on the report, not on the count: `failed` keeps going up.
        if (failures.length < FAILURE_LIMIT) {
          failures.push({
            name: entry.name,
            // The job fact (the write refusal comes in with the response
            // sentence); an unknown error does not come out raw in the report.
            reason: t(JobFailure.of(error)?.failure ?? 'row.job_unknown_error'),
          })
        }
      }

      // Inside its own `try`: `onProgress` leads to the socket `emit`, and a
      // throw there brought the whole `run()` down at file 250 of 500 -- the 250
      // created rows stayed and the batch became `FAILED`.
      try {
        const isLast = index + 1 === total
        if ((index + 1) % PROGRESS_INTERVAL === 0 || isLast) {
          input.onProgress(index + 1, failed, total)
        }
      } catch (error) {
        logger.warn(
          { err: error },
          '[FileBatchRunner] falha ao emitir progresso:',
        )
      }

      // Batch cap exceeded: stopping here is what avoids 500 identical failures.
      if (extracted.aborted) break
    }

    // Writes the generated ids back into the entries, in a single update.
    if (persisted.length > 0) {
      await this.rowFileBatches.recordEntryStorages(batch._id, persisted)
    }

    // The raw `.zip` is no longer of any use, and it is the largest object of the batch.
    // An orphan binary cannot turn a successful batch into a failure.
    if (batch.archiveStorage) {
      await this.storage.destroyBufferQuietly(
        batch.archiveStorage,
        'FileBatchRunner',
      )
    }

    return { tableSlug: table.slug, created, failed, total, failures }
  }

  private async createRow(context: {
    table: Table
    entry: RowFileBatchEntry
    archive: OpenArchive | null
    titleField: Field
    fileField: Field
    folder: { slug: string; ids: string[] } | null
    /** Batch accumulator, for the aggregate decompression cap. */
    extracted: { bytes: number; aborted: boolean }
    guardContext: GuardEvalContext
    actorUserId: string
    locale: Locale
  }): Promise<string> {
    // The title is validated **before** writing the binary. Without this, every entry
    // that fails (title empty after trim, field format) would already have
    // cost a Storage document nobody references and nobody deletes.
    const titleErrors = await this.rowService.validatePayload(
      { [context.titleField.slug]: context.entry.title },
      [context.titleField],
      [],
      { locale: context.locale },
    )

    if (titleErrors) {
      throw JobFailure.ofFieldErrors(titleErrors, 'ROW_FILE_BATCH_ROW_INVALID')
    }

    const storageId = await this.resolveStorage(context)

    // Built by hand: `FieldService.coerce` returns `undefined` for
    // FILE on purpose -- there is no way to rebuild ids in an import. A FILE field
    // is a ref list even with `multiple: false`.
    const payload: RowPayload = {
      [context.titleField.slug]: context.entry.title,
      [context.fileField.slug]: [storageId],
    }
    if (context.folder) payload[context.folder.slug] = context.folder.ids
    payload['creator'] = context.actorUserId
    // Mirrors `creator`, like `create.use-case`: without this "Modificado por"
    // is born empty on the batch record.
    payload['updater'] = context.actorUserId

    // The single bulk creation path: row guard, sanitization, hidden
    // field, payload shape, the table configured rules and the
    // `sharedRowSlug` (generated there, with the same condition as `create.use-case`).
    //
    // `creator`/`updater` go into `allowNative`: they are natives and did not come from the
    // file.
    //
    // The single path also starts calling `hashPasswords`, which this runner
    // skipped. It changes nothing today -- the batch payload has exactly two
    // fields, title (text) and attachment (FILE) --, and covers for free the day
    // someone widens that payload.
    const data = await this.bulkWrite.prepareCreateOrThrow(
      {
        table: context.table,
        data: payload,
        actorUserId: context.actorUserId,
        context: context.guardContext,
        allowNative: ['creator', 'updater'],
        locale: context.locale,
      },
      {
        deniedCode: 'ROW_FILE_BATCH_ROW_RESTRICTED',
        invalidCode: 'ROW_FILE_BATCH_ROW_INVALID',
      },
    )

    try {
      await this.rowService.create({ table: context.table, data })
    } catch (error) {
      // The binary was already written, and the row was not born: without this discard it
      // stays orphaned **and invisible** -- no record references it, and the id only
      // goes back to `batch.entries` on the success path. `rowService.create`
      // raises easily (the relationship `persist` undoes the row and
      // propagates).
      if (!context.entry.storage) {
        await this.storage.destroyBufferQuietly(storageId, 'FileBatchRunner')
      }
      throw error
    }

    return storageId
  }

  /**
   * The attachment Storage document.
   *
   * On the presigned path it already exists -- the browser uploaded the file through the
   * usual multipart. On the `.zip` path it is here that it is born.
   */
  private async resolveStorage(context: {
    entry: RowFileBatchEntry
    archive: OpenArchive | null
    actorUserId: string
    locale: Locale
    /** Batch accumulator, for the aggregate cap. Mutated here. */
    extracted: { bytes: number; aborted: boolean }
  }): Promise<string> {
    if (context.entry.storage) return context.entry.storage

    if (!context.archive || !context.entry.path) {
      throw new JobFailure(
        {
          key: 'row.file_batch_entry_empty',
          params: { name: context.entry.name },
        },
        'ROW_FILE_BATCH_ENTRY_EMPTY',
      )
    }

    const read = await context.archive.read(
      context.entry.path,
      ROW_FILE_BATCH_MAX_BYTES,
    )
    if (read.isLeft())
      throw FileBatchRunnerService.archiveEntryFailure(read.value)
    const buffer = read.value

    // The per-entry cap is not a zip-bomb guard by itself: 500 entries of 99 MB
    // would pass one by one and write ~50 GB. The accumulator is what closes it.
    context.extracted.bytes += buffer.length
    if (context.extracted.bytes > ROW_FILE_BATCH_MAX_EXTRACTED_BYTES) {
      // Marks the batch, not only this entry: the accumulator never goes back,
      // so without the signal the next 480 entries would fail with the same
      // message and the report would come with 500 identical lines.
      context.extracted.aborted = true
      throw new JobFailure(
        'row.job_extracted_too_large',
        'ARCHIVE_EXTRACTED_TOO_LARGE',
      )
    }

    const mimetype = this.storageConfig.mimetypeFor(context.entry.name)

    // `PENDING` **only for an optimizable image**, as `POST /files` decides. It was
    // `PENDING` for everything, and a `.pdf` or `.txt` stayed in that state
    // forever: there is no job that resolves it, and the storage panels would count it as
    // a pending conversion forever. It showed up running the real runner.
    const optimizable = this.storageConfig.isOptimizableImage(mimetype)

    let optimization: ValueOf<typeof STORAGE_OPTIMIZATION> =
      STORAGE_OPTIMIZATION.SKIPPED
    if (optimizable) optimization = STORAGE_OPTIMIZATION.PENDING

    const storageId = await this.storage.saveBuffer({
      buffer,
      originalName: context.entry.name,
      mimetype,
      ownerId: context.actorUserId,
      optimization,
    })

    // **The caller enqueues**, as in `storage/files/complete`. Without
    // this the key is born `.webp` (`buildKey` names every optimizable image
    // that way) and the original bytes are served under that name forever.
    if (optimizable) await this.optimization.enqueue({ storageId })

    return storageId
  }

  private async readArchive(storageId: string): Promise<Buffer> {
    const buffer = await this.storage.readBuffer(storageId)
    if (!buffer) {
      throw new JobFailure(
        'row.job_archive_missing',
        'ROW_FILE_BATCH_ARCHIVE_MISSING',
      )
    }
    return buffer
  }

  /**
   * Where the rows of the batch are born: only the nodes that still exist (the
   * folder may have been deleted between the commit and the job), and nothing
   * when the field is gone.
   */
  static rowFolder(
    fields: ReadonlyArray<Field>,
    folder: {
      readonly categoryFieldId: string | null
      readonly categoryIds: ReadonlyArray<string>
    },
  ): { slug: string; ids: string[] } | null {
    if (!folder.categoryFieldId || folder.categoryIds.length === 0) return null
    const field = fields.find(
      (entry) =>
        entry._id === folder.categoryFieldId &&
        entry.type === FIELD_TYPE.CATEGORY &&
        !entry.trashed,
    )
    if (!field) return null
    const known = new Set(CategoryTree.ids(field.category ?? []))
    const ids = folder.categoryIds.filter((id) => known.has(id))
    if (ids.length === 0) return null
    return { slug: field.slug, ids }
  }

  private requireField(
    table: Table,
    fieldId: string | null,
    missing: Message,
  ): Field {
    const field = (table.fields ?? []).find(
      (candidate) => candidate._id === fieldId && !candidate.trashed,
    )

    if (!field) {
      throw new JobFailure(missing, 'ROW_FILE_BATCH_FIELD_NOT_FOUND')
    }

    return field
  }

  /**
   * The `.zip` that does not open as a job fact (DECISIONS #58): the same `code` and the
   * same key the `archive` route answers, without the HTTP status.
   */
  private static archiveOpenFailure(refusal: ArchiveOpenRefusal): JobFailure {
    if (refusal.code === 'ARCHIVE_TOO_MANY_FILES') {
      return new JobFailure(
        {
          key: 'http.archive_too_many_files',
          params: {
            count: String(refusal.count),
            rowFileBatchMaxFiles: String(ROW_FILE_BATCH_MAX_FILES),
          },
        },
        refusal.code,
      )
    }
    return FileBatchRunnerService.ARCHIVE_OPEN_FAILURE[refusal.code]()
  }

  private static readonly ARCHIVE_OPEN_FAILURE = {
    ARCHIVE_EMPTY: (): JobFailure =>
      new JobFailure('http.archive_empty', 'ARCHIVE_EMPTY'),
    ARCHIVE_INVALID: (): JobFailure =>
      new JobFailure('http.archive_invalid', 'ARCHIVE_INVALID'),
  } satisfies Record<
    Exclude<ArchiveOpenRefusal['code'], 'ARCHIVE_TOO_MANY_FILES'>,
    () => JobFailure
  >

  /** The `.zip` entry that cannot be read, as a job fact. */
  private static archiveEntryFailure(refusal: ArchiveEntryRefusal): JobFailure {
    const { path } = refusal
    return new JobFailure(
      {
        key: FileBatchRunnerService.ARCHIVE_ENTRY_KEY[refusal.code],
        params: { path },
      },
      refusal.code,
    )
  }

  private static readonly ARCHIVE_ENTRY_KEY = {
    ARCHIVE_ENTRY_NOT_FOUND: 'http.archive_entry_not_found',
    ARCHIVE_ENTRY_TOO_LARGE: 'http.archive_entry_too_large',
    ARCHIVE_ENTRY_UNREADABLE: 'http.archive_entry_unreadable',
  } as const satisfies Record<ArchiveEntryRefusal['code'], MessageKey>
}
