import type {
  CsvImportJobPayload,
  CsvImportJobStatus,
} from './csv-import-queue.contract'
import { CsvImportQueueContract } from './csv-import-queue.contract'

/**
 * In-memory CSV import queue for unit specs (`domain.md` §10): no BullMQ, no
 * Redis. Each job lands in `enqueued` under the id `enqueue` answered, waiting
 * until the spec moves it through `statuses`; an unknown id answers `null`,
 * like a job the queue already dropped.
 */
export class CsvImportQueueFake extends CsvImportQueueContract {
  readonly enqueued = new Map<string, CsvImportJobPayload>()
  readonly statuses = new Map<string, CsvImportJobStatus>()
  closed = false

  enqueue(payload: CsvImportJobPayload): Promise<string> {
    const jobId = `csv-import-job-${this.enqueued.size + 1}`
    this.enqueued.set(jobId, payload)
    this.statuses.set(jobId, { state: 'waiting', progress: null })
    return Promise.resolve(jobId)
  }

  findPayload(jobId: string): Promise<CsvImportJobPayload | null> {
    return Promise.resolve(this.enqueued.get(jobId) ?? null)
  }

  findStatus(jobId: string): Promise<CsvImportJobStatus | null> {
    return Promise.resolve(this.statuses.get(jobId) ?? null)
  }

  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}
