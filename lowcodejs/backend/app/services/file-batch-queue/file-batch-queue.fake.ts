import type { RowFileBatchJobPayload } from './file-batch-queue.contract'
import { FileBatchQueueContract } from './file-batch-queue.contract'

/**
 * In-memory row file batch queue for unit specs (`domain.md` §10): no BullMQ,
 * no Redis. Each job lands in `enqueued` under the id `enqueue` answered; an
 * unknown id answers `null`, like a job the queue already dropped.
 */
export class FileBatchQueueFake extends FileBatchQueueContract {
  readonly enqueued = new Map<string, RowFileBatchJobPayload>()
  closed = false

  enqueue(payload: RowFileBatchJobPayload): Promise<string> {
    const jobId = `file-batch-job-${this.enqueued.size + 1}`
    this.enqueued.set(jobId, payload)
    return Promise.resolve(jobId)
  }

  findPayload(jobId: string): Promise<RowFileBatchJobPayload | null> {
    return Promise.resolve(this.enqueued.get(jobId) ?? null)
  }

  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}
