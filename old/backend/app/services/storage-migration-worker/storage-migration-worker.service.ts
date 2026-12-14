/**
 * BullMQ worker of the storage migration and cleanup jobs.
 *
 * Runs in the same process as the API: consumes the `storage-migration` queue and emits the
 * real-time progress on the `/storage-migration` namespace.
 *
 * Per file, in the migration:
 *   1. Skips if `doc.location === target_driver` (idempotent)
 *   2. Marks `migration_status = 'in_progress'`
 *   3. Up to 3 attempts: reads from the source -> writes to the target -> checks the size
 *   4. Success: `location` = target, `idle`, and emits `file_migrated`
 *      Failure: `location` = source, `failed`, and emits `file_failed`
 *
 * On cleanup: deletes each `file_id` from the old driver and emits the progress.
 */
import type { TStorageLocation } from '@lowcodejs/shared'
import { Worker, type Job } from 'bullmq'
import { Service } from 'fastify-decorators'
import type { Namespace } from 'socket.io'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { ErrorText } from '#exceptions/http.exception'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { DateContract } from '#services/date/date.contract'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import { RedisContract } from '#services/redis/redis.contract'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'

import { StorageMigrationWorkerContract } from './storage-migration-worker.contract'
import {
  STORAGE_MIGRATION_JOB,
  STORAGE_MIGRATION_QUEUE_NAME,
  CleanupJobProcessValidator,
  MigrateJobProcessValidator,
  type CleanupJobProcessPayload,
  type MigrateJobProcessPayload,
} from '../storage-migration-queue/storage-migration-queue.contract'
import { StorageMigrationSocketContract } from '../storage-migration-socket/storage-migration-socket.contract'
import {
  STORAGE_MIGRATION_EVENT,
  type StorageMigrationCompletedEvent,
  type StorageMigrationFileFailedEvent,
  type StorageMigrationFileMigratedEvent,
  type StorageMigrationProgressEvent,
  StorageMigrationRoom,
} from '../storage-migration-socket/storage-migration-socket.contract'

const RETRY_LIMIT = 3

/**
 * The channel through which the worker talks to the clients.
 *
 * It was the raw `Namespace`, and every `emit` was a broadcast: the socket
 * `protect(..., { requireMaster: true })` filters by **role**, not
 * by environment, so the MASTER connected on environment A received the `filename`,
 * `_id` and error message of each file of environment B. Now `deps()`
 * delivers the namespace already restricted to the job plan room.
 */
type MigrationChannel = Pick<Namespace, 'emit'>

type WorkerDeps = {
  namespace: MigrationChannel
  /**
   * The facade is the only one that knows how to dispatch per driver (`forDriver`), and the
   * migration needs to read from one driver and write to the other.
   */
  storageService: StorageContract
  storageConfig: StorageConfigContract
  metaCache: StorageMetaCacheService
}

/**
 * `processed` counts everything that left the queue (including a missing doc and a doc already
 * on the target driver). `succeeded` counts only what was actually copied:
 * the `completed` event did `processed - failed` and reported the skipped ones as
 * success.
 */
type JobProgressContext = {
  processed: number
  succeeded: number
  failed: number
  total: number
  startedAt: number
}

@Service()
export default class StorageMigrationWorkerService
  extends QueueWorkerBase<unknown>
  implements StorageMigrationWorkerContract
{
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  private async processInBatches<T>(
    items: ReadonlyArray<T>,
    concurrency: number,
    handler: (item: T, index: number) => Promise<void>,
  ): Promise<void> {
    // A single iterator, shared among the workers: each `next()` delivers the
    // next item to whoever asks. A manual `next()`, not `for...of`, because
    // `for...of` closes the iterator when a handler throws and would stop the others.
    const entries = items.entries()
    const slots = Math.max(1, Math.min(concurrency, items.length))
    const workers: Promise<void>[] = []

    for (let i = 0; i < slots; i++) {
      workers.push(
        (async (): Promise<void> => {
          while (true) {
            const next = entries.next()
            if (next.done) return
            const [current, item] = next.value
            await handler(item, current)
          }
        })(),
      )
    }

    await Promise.all(workers)
  }

  private async migrateOneFile(
    fileId: string,
    source: TStorageLocation,
    target: TStorageLocation,
    deps: WorkerDeps,
    jobId: string,
    ctx: JobProgressContext,
  ): Promise<void> {
    const { storageService, namespace } = deps

    const doc = await this.storages.findActive(fileId)
    if (!doc) {
      ctx.processed++
      return
    }
    if (doc.location === target) {
      ctx.processed++
      return
    }

    await this.storages.markMigrating(fileId, source)

    let attempts = 0
    let lastError: Error | null = null

    while (attempts < RETRY_LIMIT) {
      attempts++
      try {
        const sourceImpl = storageService.forDriver(source)
        const targetImpl = storageService.forDriver(target)

        // Streamed, not read whole into a Buffer: with files of up to
        // 200 MB and `STORAGE_MIGRATION_CONCURRENCY` copies in parallel, the
        // worker got to hold 1 GB of copy alone.
        const reader = await sourceImpl.read(doc.filename)
        const written = await targetImpl.writeStream(
          doc.filename,
          reader.stream,
          doc.mimetype,
          doc.size,
        )

        if (written.size !== doc.size) {
          // Deletes the broken copy, without letting that failure mask the
          // size one.
          try {
            await targetImpl.delete(doc.filename)
          } catch {
            // A copia fica; a proxima tentativa a sobrescreve.
          }
          throw new Error(
            `SIZE_MISMATCH: expected ${doc.size}, got ${written.size}`,
          )
        }

        await this.storages.markMigrated(fileId, target, this.date.now())
        deps.metaCache.invalidate(doc.filename)

        ctx.processed++
        ctx.succeeded++

        const migratedEvt: StorageMigrationFileMigratedEvent = {
          _id: doc._id.toString(),
          filename: doc.filename,
          from: source,
          to: target,
        }
        namespace.emit(STORAGE_MIGRATION_EVENT.FILE_MIGRATED, migratedEvt)
        this.emitProgress(namespace, jobId, doc.filename, ctx)
        return
      } catch (err) {
        lastError = new Error(String(err))
        if (err instanceof Error) lastError = err
        if (attempts < RETRY_LIMIT) {
          await this.sleep(1000 * attempts)
        }
      }
    }

    await this.storages.markMigrationFailed(fileId, source)
    deps.metaCache.invalidate(doc.filename)
    ctx.failed++
    ctx.processed++

    const failedEvt: StorageMigrationFileFailedEvent = {
      _id: doc._id.toString(),
      filename: doc.filename,
      error: lastError?.message ?? 'Unknown error',
      attempts,
    }
    namespace.emit(STORAGE_MIGRATION_EVENT.FILE_FAILED, failedEvt)
    this.emitProgress(namespace, jobId, doc.filename, ctx)
  }

  private newContext(total: number): JobProgressContext {
    return {
      processed: 0,
      succeeded: 0,
      failed: 0,
      total,
      startedAt: this.date.now().getTime(),
    }
  }

  /** Job percentage in BullMQ (100 when there is no file). */
  private async reportProgress(
    job: Job,
    ctx: JobProgressContext,
  ): Promise<void> {
    let progress = 100
    if (ctx.total !== 0) {
      progress = Math.round((ctx.processed / ctx.total) * 100)
    }
    await job.updateProgress(progress)
  }

  private completed(
    jobId: string,
    ctx: JobProgressContext,
  ): StorageMigrationCompletedEvent {
    return {
      job_id: jobId,
      total: ctx.total,
      succeeded: ctx.succeeded,
      failed: ctx.failed,
      duration_ms: this.date.now().getTime() - ctx.startedAt,
    }
  }

  private emitProgress(
    namespace: MigrationChannel,
    jobId: string,
    currentFilename: string | null,
    ctx: JobProgressContext,
  ): void {
    const elapsedMs = this.date.now().getTime() - ctx.startedAt
    const remaining = ctx.total - ctx.processed
    let eta_seconds: number | null = null
    if (ctx.processed > 0) {
      eta_seconds = Math.round(((elapsedMs / ctx.processed) * remaining) / 1000)
    }

    const evt: StorageMigrationProgressEvent = {
      job_id: jobId,
      processed: ctx.processed,
      total: ctx.total,
      current_filename: currentFilename,
      failed_count: ctx.failed,
      eta_seconds,
    }
    namespace.emit(STORAGE_MIGRATION_EVENT.PROGRESS, evt)
  }

  private async handleMigrate(
    job: Job<unknown>,
    payload: MigrateJobProcessPayload,
    deps: WorkerDeps,
  ): Promise<void> {
    const { source_driver, target_driver, file_ids, concurrency } = payload
    const jobId = job.id ?? 'unknown'
    const ctx = this.newContext(file_ids.length)

    logger.info(
      `[StorageMigration Worker] migrate ${jobId}: ${file_ids.length} files ${source_driver} -> ${target_driver} (concurrency=${concurrency})`,
    )

    await this.processInBatches(file_ids, concurrency, async (fileId) => {
      await this.migrateOneFile(
        fileId,
        source_driver,
        target_driver,
        deps,
        jobId,
        ctx,
      )
      await this.reportProgress(job, ctx)
    })

    deps.namespace.emit(
      STORAGE_MIGRATION_EVENT.COMPLETED,
      this.completed(jobId, ctx),
    )
  }

  private async handleCleanup(
    job: Job<unknown>,
    payload: CleanupJobProcessPayload,
    deps: WorkerDeps,
  ): Promise<void> {
    const { driver_to_clear, file_ids } = payload
    const jobId = job.id ?? 'unknown'
    const impl = deps.storageService.forDriver(driver_to_clear)
    const ctx = this.newContext(file_ids.length)

    logger.info(
      `[StorageMigration Worker] cleanup ${jobId}: deleting ${file_ids.length} files from ${driver_to_clear}`,
    )

    for (const fileId of file_ids) {
      const doc = await this.storages.findActive(fileId)
      if (!doc) {
        ctx.processed++
        continue
      }
      try {
        await impl.delete(doc.filename)
        ctx.succeeded++
      } catch (err) {
        logger.warn(
          `[StorageMigration Worker] cleanup falhou ${doc.filename}: ${ErrorText.errorMessage(err)}`,
        )
        ctx.failed++
      }
      ctx.processed++
      this.emitProgress(deps.namespace, jobId, doc.filename, ctx)
      await this.reportProgress(job, ctx)
    }

    deps.namespace.emit(
      STORAGE_MIGRATION_EVENT.COMPLETED,
      this.completed(jobId, ctx),
    )
  }

  constructor(
    private readonly storageService: StorageContract,
    private readonly storageConfig: StorageConfigContract,
    private readonly metaCache: StorageMetaCacheService,
    private readonly socket: StorageMigrationSocketContract,
    private readonly redis: RedisContract,
    private readonly storages: StorageRepository,
    private readonly date: DateContract,
  ) {
    super()
  }

  protected createWorker(): Worker<unknown> {
    const worker = new Worker<unknown>(
      STORAGE_MIGRATION_QUEUE_NAME,
      async (job: Job<unknown>): Promise<void> => {
        // The environment room only after the payload is checked: a job outside the
        // shape warns in the installation room, never in a room it named
        // itself.
        let workspaceId: string | null = null
        try {
          // The environment came in the payload: the storage credentials come from
          // its Setting. Without an environment the job belongs to the **installation**, not "to
          // everyone". Running without a filter here would make `cleanup` delete files of
          // every customer using the installation credentials.
          if (job.name === STORAGE_MIGRATION_JOB.MIGRATE) {
            const payload = this.payloadOf(MigrateJobProcessValidator, job)
            workspaceId = payload.workspace?._id ?? null
            const deps = this.deps(workspaceId)
            await TenantScope.runInPlane(payload.workspace, () =>
              this.handleMigrate(job, payload, deps),
            )
            return
          }

          if (job.name === STORAGE_MIGRATION_JOB.CLEANUP) {
            const payload = this.payloadOf(CleanupJobProcessValidator, job)
            workspaceId = payload.workspace?._id ?? null
            const deps = this.deps(workspaceId)
            await TenantScope.runInPlane(payload.workspace, () =>
              this.handleCleanup(job, payload, deps),
            )
            return
          }

          logger.warn(`[StorageMigration Worker] Job desconhecido: ${job.name}`)
        } catch (err) {
          logger.error(
            { err },
            `[StorageMigration Worker] Erro no job ${job.id}:`,
          )
          this.deps(workspaceId).namespace.emit(STORAGE_MIGRATION_EVENT.ERROR, {
            job_id: job.id ?? 'unknown',
            message: ErrorText.errorMessage(err),
          })
          throw err
        }
      },
      {
        connection: this.redis.createQueueConnection(),
        prefix: this.redis.queuePrefix(),
        // One job at a time in the queue; the per-file concurrency stays inside the
        // job, in `processInBatches`.
        concurrency: 1,
      },
    )

    worker.on('failed', (job: Job | undefined, err: Error) => {
      logger.error(
        { detail: err.message },
        `[StorageMigration Worker] Job ${job?.id} falhou:`,
      )
    })

    return worker
  }

  /**
   * The namespace only exists after the socket started (`bin/server.ts`); that is why
   * the deps are built per call, not in the constructor.
   */
  private deps(workspaceId?: string | null): WorkerDeps {
    const namespace = this.requireNamespace(
      this.socket,
      '[StorageMigration Worker] namespace /storage-migration',
    )

    return {
      namespace: namespace.to(
        StorageMigrationRoom.storageMigrationRoom(workspaceId),
      ),
      storageService: this.storageService,
      storageConfig: this.storageConfig,
      metaCache: this.metaCache,
    }
  }
}
