/**
 * BullMQ worker that converts to WebP the images uploaded in parts.
 *
 * In the multipart upload the binary goes straight from the browser to the target, so
 * Sharp lost the place where it ran — inside the request. Here it runs after
 * complete: the worker downloads the object, converts it and rewrites it under **the same
 * key**.
 *
 * The key does not change on purpose. It is already born with a `.webp` extension in
 * `POST /files`, because changing the name later would invalidate every URL already issued and
 * every reference stored in a record. Between complete and the end of this job the
 * object is the original served under a `.webp` name; the mimetype comes from the database, and the
 * browser would sniff the content anyway.
 */
import { STORAGE_LOCATION } from '@lowcodejs/shared'
import { Worker, type Job } from 'bullmq'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { Found } from '#repositories/shared/or-fail'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import { RedisContract } from '#services/redis/redis.contract'
import { StorageContract } from '#services/storage/storage.contract'
import StorageMetaCacheService from '#services/storage-meta-cache/storage-meta-cache.service'
import SharpFileProcessingService from '#services/storage-optimization-worker/internal/file-processing/file-processing.service'

import { StorageOptimizationWorkerContract } from './storage-optimization-worker.contract'
import {
  STORAGE_OPTIMIZATION_QUEUE_NAME,
  OptimizeJobProcessValidator,
} from '../storage-optimization-queue/storage-optimization-queue.contract'

@Service()
export default class StorageOptimizationWorkerService
  extends QueueWorkerBase<unknown>
  implements StorageOptimizationWorkerContract
{
  constructor(
    private readonly redis: RedisContract,
    private readonly storage: StorageContract,
    private readonly metaCache: StorageMetaCacheService,
    private readonly fileProcessing: SharpFileProcessingService,
    private readonly storages: StorageRepository,
  ) {
    super()
  }

  // Idempotent by state, not by marker: only acts while `optimization`
  // is `PENDING`, so the retry after the conversion does not convert again.
  private async optimize(storageId: string): Promise<void> {
    const document = await this.storages.findAwaitingOptimization(storageId)

    if (!document) return

    try {
      // Through the driver the file is on, not the current one: the job runs after
      // the upload, and switching the driver in the middle (local -> S3) made the read
      // look for the file where it was not yet. A document without
      // `location` predates the backfill: local.
      const driver = this.storage.forDriver(
        document.location ?? STORAGE_LOCATION.LOCAL,
      )
      const original = await this.storage.readFileBuffer(
        driver,
        document.filename,
      )
      const webp = await this.fileProcessing.optimize(original)

      const { size } = await driver.writeRaw(
        document.filename,
        webp,
        'image/webp',
      )

      await Found.orFail(this.storages.recordOptimized(document._id, size))

      this.metaCache.invalidate(document.filename)
    } catch (error) {
      logger.error(
        { err: error },
        `[StorageOptimization Worker] Falha ao converter ${document.filename}:`,
      )

      // The original file stays servable; only the conversion failed.
      await Found.orFail(this.storages.recordOptimizationFailed(document._id))

      throw error
    }
  }

  protected createWorker(): Worker<unknown> {
    return new Worker<unknown>(
      STORAGE_OPTIMIZATION_QUEUE_NAME,
      async (job: Job<unknown>): Promise<void> => {
        const payload = this.payloadOf(OptimizeJobProcessValidator, job)

        // The environment came in the payload: the target credentials come from
        // its Setting, and the document is only visible inside its own plan.
        await TenantScope.runInPlane(payload.workspace, () =>
          this.optimize(payload.storageId),
        )
      },
      {
        connection: this.redis.createQueueConnection(),
        prefix: this.redis.queuePrefix(),
        concurrency: 2,
      },
    )
  }
}
