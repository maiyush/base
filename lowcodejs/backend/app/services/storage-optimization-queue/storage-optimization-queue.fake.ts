import type { OptimizeJobPayload } from './storage-optimization-queue.contract'
import { StorageOptimizationQueueContract } from './storage-optimization-queue.contract'

/**
 * In-memory image optimization queue for unit specs (`domain.md` §10): no
 * BullMQ, no Redis. Each job lands in `enqueued`, so a spec reads which file
 * would have been converted.
 */
export class StorageOptimizationQueueFake extends StorageOptimizationQueueContract {
  readonly enqueued: OptimizeJobPayload[] = []
  closed = false

  enqueue(payload: OptimizeJobPayload): Promise<string> {
    this.enqueued.push(payload)
    return Promise.resolve(`optimize-job-${this.enqueued.length}`)
  }

  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}
