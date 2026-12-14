/** The answer of the commit: the batch and the job that runs it. */
export type FileBatchQueuedView = {
  batchId: string
  jobId: string
}

/**
 * File-batch → the response shapes of the file-batch actions. `upload` and
 * `status` answer the stored document as the repository reads it.
 */
export class FileBatchPresenter {
  static queued(batchId: string, jobId: string): FileBatchQueuedView {
    return { batchId, jobId }
  }
}
