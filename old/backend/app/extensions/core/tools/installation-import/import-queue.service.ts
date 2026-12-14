import { Queue } from 'bullmq'
import { Service } from 'fastify-decorators'

import { QueueBase } from '#services/queue/queue.service'
import { RedisContract } from '#services/redis/redis.contract'

import type { ImportJobPayload } from './import-queue.contract'
import {
  IMPORT_JOB,
  IMPORT_QUEUE_NAME,
  ImportQueueContract,
} from './import-queue.contract'

@Service()
export default class BullMQImportQueueService
  extends QueueBase
  implements ImportQueueContract
{
  constructor(private readonly redis: RedisContract) {
    super()
  }

  protected createQueue(): Queue {
    return new Queue(IMPORT_QUEUE_NAME, {
      connection: this.redis.createQueueConnection(),
      prefix: this.redis.queuePrefix(),
      defaultJobOptions: {
        /**
         * A single attempt, unlike the other queues.
         *
         * Reprocessing a half-done import is safe (the upsert by
         * `_source` guarantees that), but automatically repeating a failure that
         * is probably a configuration one (source down, invalid plan) only
         * consumes someone else's source three times. Whoever decides to rerun is the
         * operator, looking at the report.
         */
        attempts: 1,
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 200 },
      },
    })
  }

  async enqueue(payload: ImportJobPayload): Promise<string> {
    // BullMQ `jobId` = the `_id` of our job document. That way the operator
    // queries the progress by the same key the route returned.
    const job = await this.getQueue().add(IMPORT_JOB.APPLY, payload, {
      jobId: payload.jobId,
    })

    return job.id ?? payload.jobId
  }
}
