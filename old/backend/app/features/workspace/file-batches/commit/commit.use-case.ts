import { setTimeout as sleep } from 'node:timers/promises'

import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  RowFileBatchEntry,
  Table,
  Merge,
  WorkspaceFileBatchCommitPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'
import type { RowFileBatchEntryError } from '#domain/row-file-batch/row-file-batch.errors'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  fileBatchEntryException,
  fileBatchFieldException,
  fileBatchFillException,
  fileBatchFolderException,
  idempotencyKeyInProgressException,
  idempotencyKeyInvalidException,
} from '#features/workspace/file-batches/_shared.file-batch-refusal'
import {
  FileBatchPresenter,
  type FileBatchQueuedView,
} from '#features/workspace/file-batches/file-batches.presenter'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableRepository } from '#repositories/table/table.repository'
import {
  FileBatchQueueContract,
  type RowFileBatchJobPayload,
} from '#services/file-batch-queue/file-batch-queue.contract'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'

/** The `Idempotency-Key` header travels beside the body (`backend.md` §4.11). */
type Payload = Merge<
  WorkspaceFileBatchCommitPayload,
  Merge<WithActor, { readonly idempotencyKey?: string }>
>

/** How long a repeated key waits for the request that holds it to enqueue. */
const REPLAY_ATTEMPTS = 20
const REPLAY_INTERVAL_MS = 150

type Response = Either<HTTPException, FileBatchQueuedView>

@Service()
export default class WorkspaceFileBatchCommitUseCase {
  constructor(
    private readonly tables: TableRepository,
    private readonly queue: FileBatchQueueContract,
    private readonly batches: RowFileBatchRepository,
    private readonly rowService: RowService,
    private readonly storages: StorageRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const table = await this.tables.activeDetailBySlug(payload.slug)

      if (!table) {
        return left(
          HTTPException.NotFound(
            t('common.table_not_found'),
            'TABLE_NOT_FOUND',
          ),
        )
      }

      // The key only means something on the loose-files path: the `.zip` one is
      // already idempotent by `batchId`.
      let key: string | null = null
      if (!payload.batchId && payload.idempotencyKey !== undefined)
        key = payload.idempotencyKey
      if (key !== null) {
        if (!RowFileBatch.isIdempotencyKey(key))
          return left(idempotencyKeyInvalidException(t))
        const prior = await this.batches.findByIdempotencyKey(
          payload.actor.id,
          key,
        )
        if (prior) return this.replay(t, prior._id)
      }

      const fields = table.fields ?? []
      const picked = RowFileBatch.pickFields(fields, payload)
      if (picked.isLeft()) return left(fileBatchFieldException(t, picked.value))
      const { titleField, fileField } = picked.value

      const folder = RowFileBatch.pickFolder(fields, payload)
      if (folder.isLeft())
        return left(fileBatchFolderException(t, folder.value))

      const existing = await this.loadBatch(t, payload, table)
      if (existing.isLeft()) return left(existing.value)

      const batch = existing.value

      // Idempotency **of the path with `batchId`**: with the `jobId` stored, a
      // second POST returns the same job instead of creating the records again.
      // The loose files path is idempotent by the `Idempotency-Key` header, when the
      // client sends one: the unique (owner, key) index decides who creates.
      if (batch?.jobId) {
        return right(FileBatchPresenter.queued(batch.id, batch.jobId))
      }

      // **After the idempotency**, and not before: a batch already enqueued on a
      // table that later got a required field would start answering 422 instead
      // of returning the job -- the idempotent POST would stop being idempotent.
      const fillable = RowFileBatch.ensureFillable(fields, picked.value, (f) =>
        this.rowService.requiresValueOnCreate(f),
      )
      if (fillable.isLeft())
        return left(fileBatchFillException(t, fillable.value))

      // Resolved **before** storing anything: on the loose files path the
      // batch is born here, and creating the document before validating
      // would leave an orphan session on each malformed request.
      const resolved = await this.resolveEntries(payload, batch)
      if (resolved.isLeft())
        return left(fileBatchEntryException(t, resolved.value))

      const entries = resolved.value

      // The queue is an external effect, outside a database transaction (`backend.md`
      // §4.11): the job starts running as soon as it goes in, and would read a batch not yet
      // committed. Each write here is a single, atomic one; the enqueue that fails
      // deletes the batch this call created.
      let batchId = batch?.id ?? ''
      // Without a job, the freshly created batch stays orphaned: each new attempt would create
      // another. The batch that already existed stays, and the new attempt rewrites it.
      let createdHere: string | null = null

      if (batch) {
        batch.plan({
          entries,
          titleFieldId: titleField._id,
          fileFieldId: fileField._id,
          ...folder.value,
        })
        await this.batches.savePlan(batch)
      } else {
        const created = RowFileBatch.create({
          id: this.batches.nextId(),
          table: table._id,
          owner: payload.actor.id,
          entries,
          titleFieldId: titleField._id,
          fileFieldId: fileField._id,
          idempotencyKey: key,
          ...folder.value,
        })
        if (!(await this.batches.create(created))) {
          // Another request with the same key created the batch first.
          let winner: Awaited<
            ReturnType<RowFileBatchRepository['findByIdempotencyKey']>
          > = null
          if (key !== null)
            winner = await this.batches.findByIdempotencyKey(
              payload.actor.id,
              key,
            )
          if (!winner) return left(idempotencyKeyInProgressException(t))
          return this.replay(t, winner._id)
        }
        batchId = created.id
        createdHere = created.id
      }

      const queued = await this.enqueueOrDiscard(
        {
          batchId,
          actorUserId: payload.actor.id,
          // The language saved on the account, the job's one (`i18n.md` §3).
          locale: payload.actor.locale,
          // The plane is stamped by the queue, after the spread: the request
          // body cannot forge another environment.
          workspace: null,
        },
        createdHere,
      )
      if (queued.isLeft()) return this.failed(t, queued.value.cause)
      const jobId = queued.value

      // **Conditional on `jobId: null`**, and not a blind `updateOne`. Two
      // concurrent POSTs both read `jobId: null` and enqueue two jobs over the
      // same batch; without the condition, the second overwrote the `jobId` of the
      // first, which kept running invisibly -- a guaranteed duplicate, which is
      // exactly what idempotency exists to avoid.
      const claimed = await this.batches.claimJob(batchId, jobId)

      if (!claimed) {
        // Another POST won the race. Returns **its** job.
        const other = await this.batches.jobIdOf(batchId)
        if (other) return right(FileBatchPresenter.queued(batchId, other))
      }

      return right(FileBatchPresenter.queued(batchId, jobId))
    } catch (error) {
      return this.failed(t, error)
    }
  }

  /**
   * The answer of the request that already holds the key: the same batch and job. If it
   * is still enqueueing, waits a little; past that, 409 and the client retries.
   */
  private async replay(t: Translate, batchId: string): Promise<Response> {
    for (let attempt = 0; attempt < REPLAY_ATTEMPTS; attempt += 1) {
      const jobId = await this.batches.jobIdOf(batchId)
      if (jobId) return right(FileBatchPresenter.queued(batchId, jobId))
      await sleep(REPLAY_INTERVAL_MS)
    }
    return left(idempotencyKeyInProgressException(t))
  }

  /** The action's `catch`: the known refusal as it came, the rest as 500. */
  private failed(t: Translate, error: unknown): Response {
    const known = ErrorTranslation.knownException(t, error)
    if (known) return left(known)
    logger.error({ err: error }, '[workspace/file-batches > commit][error]')
    return left(
      HTTPException.InternalServerError(
        t('common.server_error'),
        'WORKSPACE_FILE_BATCH_COMMIT_ERROR',
      ),
    )
  }

  /**
   * The batch job; if the queue refuses, the batch this call created leaves, and the
   * queue error comes back as `left` for `failed`.
   */
  private async enqueueOrDiscard(
    job: RowFileBatchJobPayload,
    createdHere: string | null,
  ): Promise<Either<{ cause: unknown }, string>> {
    try {
      return right(await this.queue.enqueue(job))
    } catch (error) {
      if (createdHere) await this.batches.delete(createdHere)
      return left({ cause: error })
    }
  }

  /**
   * The existing batch, when there is one.
   *
   * With `batchId`, it came from the `archive` route and the `.zip` is already kept.
   * Without it, returns `null`: it is the loose files path, in which the browser
   * already uploaded everything through the pre-signed multipart and the batch is only born after the
   * entries pass.
   */
  private async loadBatch(
    t: Translate,
    payload: Payload,
    table: Table,
  ): Promise<Either<HTTPException, RowFileBatch | null>> {
    if (!payload.batchId) return right(null)

    // 404 and not 403: confirming that the batch exists already leaks information about
    // another person's work. The same criterion as `status`.
    const batch = await this.batches.findOwned({
      id: payload.batchId,
      owner: payload.actor.id,
      table: table._id.toString(),
    })
    if (!batch)
      return left(
        HTTPException.NotFound(
          t('row.file_batch_not_found'),
          'ROW_FILE_BATCH_NOT_FOUND',
        ),
      )
    return right(batch)
  }

  /**
   * The entries that will actually become records (`RowFileBatch.admitEntries`),
   * with the proof of possession read here: the entries of the stored batch and the actor's
   * uploads among those the body cites.
   */
  private async resolveEntries(
    payload: Payload,
    batch: RowFileBatch | null,
  ): Promise<Either<RowFileBatchEntryError, RowFileBatchEntry[]>> {
    // A single query for all the ids, and not one per entry: they are up to 500.
    const storageIds = payload.entries
      .map((item) => item.storage)
      .filter((id): id is string => Boolean(id))

    // `uploadedOwnedIds` leaves out `PENDING`: the document of a multipart that
    // was opened and never completed exists before any byte does, and an
    // abandoned upload would become the attachment of a row pointing nowhere.
    const owned = await this.storages.uploadedOwnedIds(
      storageIds,
      payload.actor.id,
    )

    const known: ReadonlyArray<RowFileBatchEntry> = batch?.entries ?? []
    return RowFileBatch.admitEntries(payload.entries, { known, owned })
  }
}
