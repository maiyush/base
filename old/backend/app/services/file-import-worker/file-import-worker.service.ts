import { Worker, type Job } from 'bullmq'
import { Service } from 'fastify-decorators'
import type { Namespace } from 'socket.io'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import { DateContract } from '#services/date/date.contract'
import {
  FILE_IMPORT_JOB,
  FILE_IMPORT_QUEUE_NAME,
  FileImportJobProcessValidator,
  type FileImportJobPayload,
} from '#services/file-import-queue/file-import-queue.contract'
import {
  FileImportSocketContract,
  type FileImportCompletedEvent,
  type FileImportProgressEvent,
} from '#services/file-import-socket/file-import-socket.contract'
import {
  JOB_ROOM_EVENT,
  type JobErrorEvent,
} from '#services/job-room-namespace/job-room-namespace.service'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import { RedisContract } from '#services/redis/redis.contract'
import { StorageContract } from '#services/storage/storage.contract'

import {
  FileImportWorkerContract,
  type FileImportRun,
  type FileImportRunResult,
} from './file-import-worker.contract'

/** Age from which an abandoned session is swept. */
const SESSION_TTL_MS = 24 * 60 * 60 * 1000

/** How many old sessions each job sweeps. A cap so the job does not become a cleanup run. */
const CLEANUP_BATCH = 20

/** The job with the payload already checked by the queue validator. */
type CheckedJob = Pick<Job<FileImportJobPayload>, 'id' | 'data'>

@Service()
export default class FileImportWorkerService
  extends QueueWorkerBase<unknown>
  implements FileImportWorkerContract
{
  /** The use-case each job runs, handed over by `start` (`bin/server.ts`). */
  private run: FileImportRun | null = null

  constructor(
    private readonly storage: StorageContract,
    private readonly socket: FileImportSocketContract,
    private readonly redis: RedisContract,
    private readonly tableImports: TableImportRepository,
    private readonly date: DateContract,
  ) {
    super()
  }

  /** Idempotent: the first `run` stays, as the first worker does. */
  override start(run?: FileImportRun): Worker<unknown> {
    if (run && !this.run) this.run = run
    return super.start()
  }

  protected createWorker(): Worker<unknown> {
    const worker = new Worker<unknown>(
      FILE_IMPORT_QUEUE_NAME,
      async (job: Job<unknown>): Promise<void> => {
        if (job.name !== FILE_IMPORT_JOB.IMPORT) {
          logger.warn(`[FileImportWorker] Job desconhecido: ${job.name}`)
          return
        }

        // The job carries the plan because the worker runs outside the request, where the
        // scope `AsyncLocalStorage` is empty and fails closed. Without an
        // environment the import belongs to the **installation**.
        const checked: CheckedJob = {
          id: job.id,
          data: this.payloadOf(FileImportJobProcessValidator, job),
        }
        await TenantScope.runInPlane(checked.data.workspace, () =>
          this.process(checked),
        )
      },
      {
        connection: this.redis.createQueueConnection(),
        prefix: this.redis.queuePrefix(),
        // Low on purpose: each job creates a table, fields and thousands of rows,
        // and the contention here is the database, not Node.
        concurrency: 2,
      },
    )

    this.logLifecycle(worker, 'FileImportWorker')

    return worker
  }

  private async process(job: CheckedJob): Promise<void> {
    const jobId = job.id ?? ''
    const room = TenantScope.jobRoom(job.data.workspace?._id, jobId)
    const namespace = this.requireNamespace(
      this.socket,
      '[FileImportWorker] namespace /table-file-import',
    )

    // The last progress write is fired microseconds before the
    // runner returns. Without holding the promise, it may land **after**
    // the final update and rewrite `status: RUNNING` / `step` over the
    // outcome -- and the document gets stuck on a bar that never completes,
    // while the socket already said COMPLETED. Keeping the last one is enough: the
    // writes are sequential and the one that matters is the final one.
    let pendingProgress: Promise<void> = Promise.resolve()

    try {
      if (!this.run) throw new Error('[FileImportWorker] run nao configurado')
      const ran = await this.run({
        importId: job.data.importId,
        actorUserId: job.data.actorUserId,
        locale: job.data.locale,
        onProgress: (progress) => {
          const event: FileImportProgressEvent = { job_id: jobId, ...progress }
          namespace.to(room).emit(JOB_ROOM_EVENT.PROGRESS, event)

          // Also writes to the document: the socket serves the open tab, and
          // `GET /tables/imports/:id` serves whoever closed it and came back.
          pendingProgress = this.persistProgress(
            job.data.importId,
            progress.step,
            {
              processed: progress.processed,
              total: progress.total,
              errors: progress.errors,
            },
          )
        },
      })

      await pendingProgress

      // The expected failure is published like the unexpected one: the job fact
      // (`code`, key) is what the error event carries.
      if (ran.isLeft()) {
        await this.publishFailure(job, room, namespace, ran.value)
      } else {
        await this.publishOutcome(job, room, namespace, ran.value)
      }
    } catch (error) {
      // Same reason as the `await` of the success branch: an in-flight progress cannot
      // rewrite the FAILED after it.
      await pendingProgress
      await this.publishFailure(job, room, namespace, error)
    }

    // Opportunistic sweep: the backend has no task scheduler, and the
    // cleanup runs at the end of each job.
    await this.sweep()
  }

  /** COMPLETED or PARTIAL: the outcome, the file discarded and the event. */
  private async publishOutcome(
    job: CheckedJob,
    room: string,
    namespace: Namespace,
    result: FileImportRunResult,
  ): Promise<void> {
    const partial = result.failed > 0

    // COMPLETED or PARTIAL: the outcome is a session rule
    // (`TableImport.outcomeOf`), which the repository applies.
    await this.tableImports.recordOutcome(job.data.importId, {
      table: result.tableId,
      failures: result.failures,
      total: result.total,
      failed: result.failed,
      committedAt: this.date.now(),
    })

    // The raw file has served its purpose: keeping 25 MB in storage after the
    // table exists is just cost. Failing here does not undo the import: without the
    // try, the error fell into the `catch` below and the already COMPLETED document became
    // FAILED, with the table created. Whatever file remains leaves in the sweep.
    try {
      await this.discardFile(job.data.importId)
    } catch (error) {
      logger.warn(
        { err: error },
        '[FileImportWorker] falha ao descartar o arquivo:',
      )
    }

    const event: FileImportCompletedEvent = {
      job_id: job.id ?? '',
      table_slug: result.tableSlug,
      imported: result.imported,
      errors: result.failed,
      total: result.total,
      partial,
    }

    this.socket.storeResult(job.id ?? '', { kind: 'completed', event })
    namespace.to(room).emit(JOB_ROOM_EVENT.COMPLETED, event)
  }

  /** FAILED: the document, the stored result and the error event. */
  private async publishFailure(
    job: CheckedJob,
    room: string,
    namespace: Namespace,
    error: unknown,
  ): Promise<void> {
    const jobId = job.id ?? ''
    const event: JobErrorEvent = {
      job_id: jobId,
      message: this.errorMessage(
        job.data.locale,
        error,
        'row.job_import_error',
      ),
      cause: this.errorCause(error, 'FILE_IMPORT_ERROR'),
    }

    await this.tableImports.markFailed(job.data.importId)

    this.socket.storeResult(jobId, { kind: 'error', event })
    namespace.to(room).emit(JOB_ROOM_EVENT.ERROR, event)

    logger.error({ err: error }, '[FileImportWorker] falha na importacao:')
  }

  private async persistProgress(
    importId: string,
    step: FileImportProgressEvent['step'],
    counters: { processed: number; total: number; errors: number },
  ): Promise<void> {
    try {
      // Only while the import has not finished (`TableImport.PROGRESS_STATUSES`):
      // late progress does not rewrite the outcome.
      await this.tableImports.recordProgress(importId, step, counters)
    } catch (error) {
      // Progress is informative: losing it cannot bring down the import.
      logger.warn(
        { err: error },
        '[FileImportWorker] falha ao gravar progresso:',
      )
    }
  }

  private async discardFile(importId: string): Promise<void> {
    const document = await this.tableImports.detail(importId)
    if (!document?.storage) return

    await this.storage.destroyBuffer(document.storage)
    await this.tableImports.releaseFile(importId)
  }

  /** Deletes abandoned sessions and the file they still hold. */
  private async sweep(): Promise<void> {
    try {
      const cutoff = new Date(this.date.now().getTime() - SESSION_TTL_MS)
      const stale = await this.tableImports.listStale(cutoff, CLEANUP_BATCH)

      for (const document of stale) {
        if (document.storage) {
          await this.storage.destroyBuffer(document.storage)
        }
        await this.tableImports.delete(document._id)
      }
    } catch (error) {
      logger.warn(
        { err: error },
        '[FileImportWorker] falha na varredura de sessoes:',
      )
    }
  }
}
