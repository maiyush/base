import { ROW_FILE_BATCH_STATUS } from '@lowcodejs/shared'
import type { TRowFileBatchStatus } from '@lowcodejs/shared'
import { Worker, type Job } from 'bullmq'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import { DateContract } from '#services/date/date.contract'
import {
  ROW_FILE_BATCH_JOB,
  ROW_FILE_BATCH_QUEUE_NAME,
  RowFileBatchJobProcessValidator,
  type RowFileBatchJobPayload,
} from '#services/file-batch-queue/file-batch-queue.contract'
import {
  FileBatchSocketContract,
  type RowFileBatchCompletedEvent,
  type RowFileBatchProgressEvent,
} from '#services/file-batch-socket/file-batch-socket.contract'
import FileBatchRunnerService from '#services/file-batch-worker/internal/file-batch-runner/file-batch-runner.service'
import {
  JOB_ROOM_EVENT,
  type JobErrorEvent,
} from '#services/job-room-namespace/job-room-namespace.service'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import { RedisContract } from '#services/redis/redis.contract'
import { StorageContract } from '#services/storage/storage.contract'

import { FileBatchWorkerContract } from './file-batch-worker.contract'

/** Age from which an abandoned batch is swept. */
const SESSION_TTL_MS = 24 * 60 * 60 * 1000

/** How many old batches each job sweeps. A cap so the job does not become a cleanup run. */
const CLEANUP_BATCH = 20

/**
 * Batch plumbing: queue, scope, room, event.
 *
 * The execution lives in `file-batch-runner`, out of here on purpose -- mixing
 * the two things was what left the `csv-import` worker with 330 lines without a
 * testable entry point.
 */
/** The job with the payload already checked by the queue validator. */
type CheckedJob = Pick<Job<RowFileBatchJobPayload>, 'id' | 'data'>

@Service()
export default class FileBatchWorkerService
  extends QueueWorkerBase<unknown>
  implements FileBatchWorkerContract
{
  constructor(
    private readonly runner: FileBatchRunnerService,
    private readonly socket: FileBatchSocketContract,
    private readonly storage: StorageContract,
    private readonly redis: RedisContract,
    private readonly rowFileBatches: RowFileBatchRepository,
    private readonly date: DateContract,
  ) {
    super()
  }

  protected createWorker(): Worker<unknown> {
    const worker = new Worker<unknown>(
      ROW_FILE_BATCH_QUEUE_NAME,
      async (job: Job<unknown>): Promise<void> => {
        if (job.name !== ROW_FILE_BATCH_JOB.CREATE) {
          logger.warn(`[FileBatchWorker] Job desconhecido: ${job.name}`)
          return
        }

        // The job carries the plan because the worker runs outside the request, where the
        // scope `AsyncLocalStorage` is empty and fails closed. Without an
        // environment the batch belongs to the **installation**. The e2e does not catch the lack of this:
        // `setScopeFallbackForTests()` swaps the throw for `unfiltered`.
        const checked: CheckedJob = {
          id: job.id,
          data: this.payloadOf(RowFileBatchJobProcessValidator, job),
        }
        await TenantScope.runInPlane(checked.data.workspace, () =>
          this.process(checked),
        )
      },
      {
        connection: this.redis.createQueueConnection(),
        prefix: this.redis.queuePrefix(),
        // Low on purpose: each job writes up to 500 files and creates the
        // records one by one, and the contention is the database and storage, not Node.
        concurrency: 2,
      },
    )

    this.logLifecycle(worker, 'FileBatchWorker')

    return worker
  }

  private async process(job: CheckedJob): Promise<void> {
    const jobId = job.id ?? ''
    const room = TenantScope.jobRoom(job.data.workspace?._id, jobId)

    // The last progress write is fired microseconds before the
    // runner returns. Without holding the promise, it may land **after**
    // the final update and rewrite `status: RUNNING` over the outcome -- and
    // the document gets stuck on a bar that never completes, while the socket
    // already said COMPLETED. Keeping the last one is enough: the writes are sequential.
    let pendingProgress: Promise<void> = Promise.resolve()

    try {
      // **Inside the `try`.** Outside it, a not yet initialized namespace
      // raised out of `process()`: the document never became `FAILED`,
      // it stayed in the `PENDING`/`RUNNING` it was in, the `.zip` stayed retained, the
      // sweep did not run and -- with `attempts: 1` -- nothing tried again. The
      // screen kept spinning forever.
      const namespace = this.requireNamespace(
        this.socket,
        '[FileBatchWorker] namespace /row-file-batch',
      )

      const result = await this.runner.run({
        batchId: job.data.batchId,
        actorUserId: job.data.actorUserId,
        locale: job.data.locale,
        onProgress: (processed, errors, total) => {
          const event: RowFileBatchProgressEvent = {
            job_id: jobId,
            processed,
            total,
            errors,
          }
          namespace.to(room).emit(JOB_ROOM_EVENT.PROGRESS, event)

          // Also writes to the document: the socket serves the open tab, and the status
          // route serves whoever closed it and came back.
          pendingProgress = this.persistProgress(job.data.batchId, {
            processed,
            total,
            errors,
          })
        },
      })

      await pendingProgress

      const partial = result.failed > 0

      let outcome: TRowFileBatchStatus = ROW_FILE_BATCH_STATUS.COMPLETED
      if (partial) outcome = ROW_FILE_BATCH_STATUS.PARTIAL
      // `PARTIAL` would lie when **nothing** went in: no part was created at all.
      if (partial && result.created === 0) {
        outcome = ROW_FILE_BATCH_STATUS.FAILED
      }

      await this.rowFileBatches.recordOutcome(job.data.batchId, {
        status: outcome,
        failures: result.failures,
        counters: {
          processed: result.total,
          total: result.total,
          errors: result.failed,
        },
        committedAt: this.date.now(),
      })

      const event: RowFileBatchCompletedEvent = {
        job_id: jobId,
        table_slug: result.tableSlug,
        created: result.created,
        errors: result.failed,
        total: result.total,
        partial,
      }

      this.socket.storeResult(jobId, { kind: 'completed', event })
      namespace.to(room).emit(JOB_ROOM_EVENT.COMPLETED, event)
    } catch (error) {
      // Same reason as the `await` of the success branch: an in-flight progress cannot
      // rewrite the FAILED after it.
      await pendingProgress

      const event: JobErrorEvent = {
        job_id: jobId,
        message: this.errorMessage(
          job.data.locale,
          error,
          'row.job_file_batch_error',
        ),
        cause: this.errorCause(error, 'ROW_FILE_BATCH_ERROR'),
      }

      // `FAILED` is written **before** the discard: if the discard raised
      // (its `findOne` is not protected), the `updateOne` would never run and the
      // batch would get stuck in the last `RUNNING` written by the progress -- with the
      // screen `refetchInterval` spinning forever, because `RUNNING` is not
      // a terminal status.
      await this.rowFileBatches.markFailed(job.data.batchId)

      // The outcome is already written; if the namespace is precisely what failed,
      // warning through the socket is what **cannot** bring down the rest.
      this.socket.storeResult(jobId, { kind: 'error', event })
      this.socket.namespace()?.to(room).emit(JOB_ROOM_EVENT.ERROR, event)

      logger.error({ err: error }, '[FileBatchWorker] falha no lote:')

      // Drops the `.zip` after the outcome is written: a failing batch holds up to
      // 100 MB, and now the sweep reaches it anyway -- this only
      // anticipates it.
      await this.discardBatchFiles(job.data.batchId)
    }

    // Opportunistic sweep: the backend has no task scheduler, and the
    // cleanup runs at the end of each job.
    await this.sweep()
  }

  private async persistProgress(
    batchId: string,
    counters: { processed: number; total: number; errors: number },
  ): Promise<void> {
    try {
      // Only while the batch has not finished. Progress writes go out
      // one per event, without waiting for the previous one, and the worker only holds the
      // last: an earlier one could land after the outcome and
      // rewrite `RUNNING` over COMPLETED/FAILED. The repository only
      // writes over an active status, so late progress does not match.
      await this.rowFileBatches.recordProgress(batchId, counters)
    } catch (error) {
      // Progress is informative: losing it cannot bring down the batch.
      logger.warn(
        { err: error },
        '[FileBatchWorker] falha ao gravar progresso:',
      )
    }
  }

  /**
   * Deletes old batches and the files they still hold.
   *
   * Here the sweep weighs more than in `file-import`: a batch abandoned before
   * the commit holds a `.zip` of up to 100 MB, and one abandoned **after**
   * uploading loose files holds up to 500 Storage documents no record
   * references.
   *
   * **`RUNNING` is left out.** A batch of 500 files committed yesterday and
   * executed today has a `createdAt` older than 24h, and the sweep of **another**
   * job (concurrency is 2) would delete it in the middle of execution: the already
   * adopted attachments would vanish and `deleteOne` would take the document the runner still reads,
   * leaving the user bar stuck forever. The cut also became
   * `updatedAt`: `createdAt` does not move while the batch is being processed.
   *
   * **`PARTIAL` counts as adopted.** Part of the records **was** created, and they
   * reference exactly those `entry.storage`: discarding them would delete an attachment of
   * a live record, silently.
   */
  private async sweep(): Promise<void> {
    try {
      const cutoff = new Date(this.date.now().getTime() - SESSION_TTL_MS)
      const stale = await this.rowFileBatches.listStale(cutoff, CLEANUP_BATCH)

      for (const document of stale) {
        // A batch that created records had its attachments **adopted** by them: deleting
        // the Storage would delete the record attachment. Only the `.zip`, which nobody
        // references, is always disposable.
        const adopted =
          document.status === ROW_FILE_BATCH_STATUS.COMPLETED ||
          document.status === ROW_FILE_BATCH_STATUS.PARTIAL

        if (document.archiveStorage) {
          await this.discard(document.archiveStorage)
        }

        if (!adopted) {
          for (const entry of document.entries) {
            if (entry.storage) await this.discard(entry.storage)
          }
        }

        await this.rowFileBatches.delete(document._id)
      }
    } catch (error) {
      logger.warn(
        { err: error },
        '[FileBatchWorker] falha na varredura de lotes:',
      )
    }
  }

  /** Drops the `.zip` of a batch. Never raises: the outcome is already written. */
  private async discardBatchFiles(batchId: string): Promise<void> {
    try {
      const document = await this.rowFileBatches.detail(batchId)
      if (!document) return

      if (document.archiveStorage) await this.discard(document.archiveStorage)

      await this.rowFileBatches.releaseArchive(batchId)
    } catch (error) {
      logger.warn(
        { err: error },
        '[FileBatchWorker] falha ao largar o compactado:',
      )
    }
  }

  /** A binary that resists cannot block the sweep of the others. */
  private async discard(storageId: string): Promise<void> {
    await this.storage.destroyBufferQuietly(storageId, 'FileBatchWorker')
  }
}
