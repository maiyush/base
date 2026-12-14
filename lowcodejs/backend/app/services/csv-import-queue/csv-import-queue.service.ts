import type { Queue } from 'bullmq'
import { Service } from 'fastify-decorators'

import { DateContract } from '#services/date/date.contract'
import { QueueBase } from '#services/queue/queue.service'
import { RedisContract } from '#services/redis/redis.contract'

import {
  CSV_IMPORT_JOB,
  CSV_IMPORT_QUEUE_NAME,
  CsvImportQueueContract,
  type CsvImportJobPayload,
  type CsvImportJobStatus,
} from './csv-import-queue.contract'

/** The BullMQ state in the polling vocabulary; the rest is `unknown`. */
const STATE_BY_JOB_STATE: Partial<Record<string, CsvImportJobStatus['state']>> =
  {
    waiting: 'waiting',
    delayed: 'waiting',
    prioritized: 'waiting',
    active: 'active',
    completed: 'completed',
    failed: 'failed',
  }

@Service()
export default class CsvImportQueueService
  extends QueueBase
  implements CsvImportQueueContract
{
  constructor(
    private readonly redis: RedisContract,
    private readonly date: DateContract,
  ) {
    super()
  }

  protected createQueue(): Queue {
    return this.singleAttemptQueue(CSV_IMPORT_QUEUE_NAME, this.redis)
  }

  async enqueue(payload: CsvImportJobPayload): Promise<string> {
    const jobId = this.buildJobId(CSV_IMPORT_JOB.IMPORT, this.date.now())
    const job = await this.getQueue().add(CSV_IMPORT_JOB.IMPORT, payload, {
      jobId,
    })
    return job.id ?? jobId
  }

  async findPayload(jobId: string): Promise<CsvImportJobPayload | null> {
    return this.findJobData<CsvImportJobPayload>(jobId)
  }

  async findStatus(jobId: string): Promise<CsvImportJobStatus | null> {
    const job = await this.getQueue().getJob(jobId)
    if (!job) return null

    const state = await job.getState()
    const normalized = STATE_BY_JOB_STATE[state] ?? 'unknown'

    // The worker publishes `{ processed, total }` with `updateProgress`.
    let progress: CsvImportJobStatus['progress'] = null
    const raw = job.progress
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'processed' in raw &&
      'total' in raw &&
      typeof raw.processed === 'number' &&
      typeof raw.total === 'number'
    ) {
      progress = { processed: raw.processed, total: raw.total }
    }

    return { state: normalized, progress }
  }
}
