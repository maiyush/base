import type { Queue } from 'bullmq'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { DateContract } from '#services/date/date.contract'
import { QueueBase } from '#services/queue/queue.service'
import { RedisContract } from '#services/redis/redis.contract'

import {
  FILE_IMPORT_JOB,
  FILE_IMPORT_QUEUE_NAME,
  FileImportQueueContract,
  type FileImportJobPayload,
} from './file-import-queue.contract'

@Service()
export default class FileImportQueueService
  extends QueueBase
  implements FileImportQueueContract
{
  constructor(
    private readonly redis: RedisContract,
    private readonly date: DateContract,
  ) {
    super()
  }

  protected createQueue(): Queue {
    // `attempts: 1`: reprocessing an import would create the table again.
    // A failure here is a human decision, not a retry.
    return this.singleAttemptQueue(FILE_IMPORT_QUEUE_NAME, this.redis)
  }

  nextJobId(): string {
    return this.buildJobId(FILE_IMPORT_JOB.IMPORT, this.date.now())
  }

  async enqueue(payload: FileImportJobPayload): Promise<string> {
    const jobId = payload.jobId ?? this.nextJobId()

    // The plan is stamped **after** the spread, on purpose: this way the caller
    // cannot erase it nor forge another environment in the request body.
    const job = await this.getQueue().add(
      FILE_IMPORT_JOB.IMPORT,
      { ...payload, jobId, workspace: TenantScope.currentWorkspaceScope() },
      { jobId },
    )

    return job.id ?? jobId
  }

  async findPayload(jobId: string): Promise<FileImportJobPayload | null> {
    return this.findJobData<FileImportJobPayload>(jobId)
  }
}
