import type { Queue } from 'bullmq'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { QueueBase } from '#services/queue/queue.service'
import { RedisContract } from '#services/redis/redis.contract'

import {
  FileBatchQueueContract,
  ROW_FILE_BATCH_JOB,
  ROW_FILE_BATCH_QUEUE_NAME,
  type RowFileBatchJobPayload,
} from './file-batch-queue.contract'

@Service()
export default class FileBatchQueueService
  extends QueueBase
  implements FileBatchQueueContract
{
  constructor(private readonly redis: RedisContract) {
    super()
  }

  protected createQueue(): Queue {
    // `attempts: 1`: reprocessing a batch would create the records again, and without
    // a per-file idempotency key that is a guaranteed duplicate. A failure here
    // is a human decision, not a retry.
    return this.singleAttemptQueue(ROW_FILE_BATCH_QUEUE_NAME, this.redis)
  }

  async enqueue(payload: RowFileBatchJobPayload): Promise<string> {
    // **Deterministic by batch**, not random like the siblings: BullMQ
    // ignores an `add` whose `jobId` already exists, and that is what makes two concurrent
    // POSTs on the same batch become **one** job. With a random id both
    // went into the queue, the runner ran the same batch twice, and on the
    // `.zip` path the second still found the file already discarded by the
    // first and wrote FAILED over a COMPLETED.
    // Separator `-` and not `:`: BullMQ refuses a `jobId` with colons, which are
    // the separator of its keys in Redis. See `buildJobId` in `QueueBase`.
    const jobId = `${ROW_FILE_BATCH_JOB.CREATE}-${payload.batchId}`

    // The plan is stamped **after** the spread, on purpose: this way the caller
    // cannot erase it nor forge another environment in the request body.
    const job = await this.getQueue().add(
      ROW_FILE_BATCH_JOB.CREATE,
      { ...payload, workspace: TenantScope.currentWorkspaceScope() },
      { jobId },
    )

    return job.id ?? jobId
  }

  async findPayload(jobId: string): Promise<RowFileBatchJobPayload | null> {
    return this.findJobData<RowFileBatchJobPayload>(jobId)
  }
}
