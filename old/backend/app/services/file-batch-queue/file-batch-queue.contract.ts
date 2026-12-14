import { ValidatorRules, z } from '#core/validator'

export const ROW_FILE_BATCH_QUEUE_NAME = 'row-file-batch'

export const ROW_FILE_BATCH_JOB = { CREATE: 'create' } as const

export type RowFileBatchJobName =
  (typeof ROW_FILE_BATCH_JOB)[keyof typeof ROW_FILE_BATCH_JOB]

/**
 * The job carries the **pointer**, not the configuration.
 *
 * The files, the edited titles and the field mapping live in the
 * `RowFileBatch` document, which the worker reads. Duplicating that in the payload would put a list of
 * up to 500 entries inside Redis and create two sources of truth -- and the status
 * route reads from the document anyway. It is the defect `csv-import`
 * has: it sends the whole CSV in the payload.
 *
 * `workspace` is the exception, and it is required: the worker runs **outside** the request,
 * where the scope `AsyncLocalStorage` is empty and fails closed. `null`
 * means installation.
 *
 * Checked at the worker entry: Redis returns JSON, and the BullMQ type
 * proves nothing about it.
 */
export const RowFileBatchJobProcessValidator = z.object({
  batchId: z.string(),
  actorUserId: z.string(),
  locale: ValidatorRules.jobLocale(),
  workspace: ValidatorRules.jobWorkspace(),
})

export type RowFileBatchJobPayload = Readonly<
  z.infer<typeof RowFileBatchJobProcessValidator>
>

export abstract class FileBatchQueueContract {
  abstract enqueue(payload: RowFileBatchJobPayload): Promise<string>

  /**
   * The payload of a job. It is what the socket uses to prove that whoever asked to
   * join the room is the job owner.
   */
  abstract findPayload(jobId: string): Promise<RowFileBatchJobPayload | null>

  abstract close(): Promise<void>
}
