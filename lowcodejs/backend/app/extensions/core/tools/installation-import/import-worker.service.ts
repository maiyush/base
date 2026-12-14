import { Worker, type Job } from 'bullmq'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { QueueWorkerBase } from '#services/queue-worker/queue-worker.service'
import { RedisContract } from '#services/redis/redis.contract'

import MongoImportExecutorService from './import-executor.service'
import {
  IMPORT_JOB,
  IMPORT_QUEUE_NAME,
  ImportJobProcessValidator,
} from './import-queue.contract'
import { ImportWorkerContract } from './import-worker.contract'

/**
 * One job at a time.
 *
 * Two simultaneous imports would compete for the same target table and the
 * same `_schema`, and recompiling the dynamic model is not made for that.
 * Serializing here is cheaper than discovering the race in production.
 */
const IMPORT_WORKER_CONCURRENCY = 1

@Service()
export default class ImportWorkerService
  extends QueueWorkerBase<unknown>
  implements ImportWorkerContract
{
  constructor(
    private readonly executor: MongoImportExecutorService,
    private readonly redis: RedisContract,
  ) {
    super()
  }

  protected createWorker(): Worker<unknown> {
    const worker = new Worker<unknown>(
      IMPORT_QUEUE_NAME,
      async (job: Job<unknown>): Promise<void> => {
        if (job.name !== IMPORT_JOB.APPLY) {
          logger.warn(`[ImportWorker] Job desconhecido: ${job.name}`)
          return
        }

        await this.process(job)
      },
      {
        connection: this.redis.createQueueConnection(),
        prefix: this.redis.queuePrefix(),
        concurrency: IMPORT_WORKER_CONCURRENCY,
      },
    )

    this.logLifecycle(worker, 'ImportWorker')

    return worker
  }

  /**
   * Rehydrates the environment before touching any scoped model.
   *
   * The worker runs outside the request, and `ScopedCollection` fails closed: without
   * this, the first query to `TableModel` would throw instead of importing. Without an
   * environment, the installation plane (`runInPlane`).
   */
  private async process(job: Job<unknown>): Promise<void> {
    const { workspace, jobId, planId, actorUserId, locale } = this.payloadOf(
      ImportJobProcessValidator,
      job,
    )
    const t = this.i18n.translator(locale)

    await TenantScope.runInPlane(workspace, () =>
      this.executor.run(t, { jobId, planId, userId: actorUserId }),
    )
  }
}
