import type { FileImportJobPayload } from './file-import-queue.contract'
import { FileImportQueueContract } from './file-import-queue.contract'

/**
 * In-memory table file import queue for unit specs (`domain.md` §10): no
 * BullMQ, no Redis. `nextJobId` counts (`file-import-job-1`…), `enqueue` keeps
 * the job in `enqueued` under the `jobId` the caller already claimed (or a new
 * one), and an unknown id answers `null`.
 */
export class FileImportQueueFake extends FileImportQueueContract {
  readonly enqueued = new Map<string, FileImportJobPayload>()
  closed = false
  private sequence = 0

  nextJobId(): string {
    this.sequence += 1
    return `file-import-job-${this.sequence}`
  }

  enqueue(payload: FileImportJobPayload): Promise<string> {
    const jobId = payload.jobId ?? this.nextJobId()
    this.enqueued.set(jobId, { ...payload, jobId })
    return Promise.resolve(jobId)
  }

  findPayload(jobId: string): Promise<FileImportJobPayload | null> {
    return Promise.resolve(this.enqueued.get(jobId) ?? null)
  }

  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}
