import { Queue } from 'bullmq'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { DateContract } from '#services/date/date.contract'
import { QueueBase } from '#services/queue/queue.service'
import { RedisContract } from '#services/redis/redis.contract'

import {
  STORAGE_OPTIMIZATION_JOB,
  STORAGE_OPTIMIZATION_QUEUE_NAME,
  StorageOptimizationQueueContract,
  type OptimizeJobPayload,
} from './storage-optimization-queue.contract'

@Service()
export default class BullMQStorageOptimizationQueueService
  extends QueueBase
  implements StorageOptimizationQueueContract
{
  constructor(
    private readonly redis: RedisContract,
    private readonly date: DateContract,
  ) {
    super()
  }

  protected createQueue(): Queue {
    return new Queue(STORAGE_OPTIMIZATION_QUEUE_NAME, {
      connection: this.redis.createQueueConnection(),
      prefix: this.redis.queuePrefix(),
      defaultJobOptions: {
        // Reprocessing is cheap and idempotent: the job only runs while
        // `optimization` is `pending`.
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 },
      },
    })
  }

  async enqueue(payload: OptimizeJobPayload): Promise<string> {
    // The scope comes after the spread so the caller cannot erase it.
    const job = await this.getQueue().add(
      STORAGE_OPTIMIZATION_JOB.OPTIMIZE,
      { ...payload, workspace: TenantScope.currentWorkspaceScope() },
      {
        jobId: this.buildJobId(
          STORAGE_OPTIMIZATION_JOB.OPTIMIZE,
          this.date.now(),
        ),
      },
    )

    return job.id ?? ''
  }
}
