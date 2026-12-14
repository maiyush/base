import type { ImportJobPayload } from './import-queue.contract'
import { ImportQueueContract } from './import-queue.contract'

/**
 * In-memory installation import queue for unit specs (`domain.md` §10): no
 * BullMQ, no Redis. Each job lands in `enqueued`, so a spec reads what the
 * worker would have received.
 */
export class ImportQueueFake extends ImportQueueContract {
  readonly enqueued: ImportJobPayload[] = []
  closed = false

  enqueue(payload: ImportJobPayload): Promise<string> {
    this.enqueued.push(payload)
    return Promise.resolve(payload.jobId)
  }

  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}
