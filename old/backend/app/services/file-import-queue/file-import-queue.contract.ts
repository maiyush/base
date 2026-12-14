import { ValidatorRules, z } from '#core/validator'

export const FILE_IMPORT_QUEUE_NAME = 'table-file-import'

export const FILE_IMPORT_JOB = { IMPORT: 'import' } as const

export type FileImportJobName =
  (typeof FILE_IMPORT_JOB)[keyof typeof FILE_IMPORT_JOB]

/**
 * The job carries the **pointer**, not the configuration.
 *
 * Table name, style and the mapping of each column live in the
 * `TableImport` document, which the worker reads. Duplicating that in the payload would put the
 * whole configuration inside Redis and create two sources of truth for the
 * same data -- and the route `status` reads from the document anyway.
 *
 * `workspace` is the exception, and it is required: the worker runs **outside** the request,
 * where the scope `AsyncLocalStorage` is empty and fails closed. `null`
 * means installation.
 *
 * Checked at the worker entry: Redis returns JSON, and the BullMQ type
 * proves nothing about it.
 */
export const FileImportJobProcessValidator = z.object({
  importId: z.string(),
  actorUserId: z.string(),
  locale: ValidatorRules.jobLocale(),
  workspace: ValidatorRules.jobWorkspace(),
  /**
   * The id the caller already wrote in the document to claim the import.
   * Absent, the queue picks one (`nextJobId`).
   */
  jobId: z.string().optional(),
})

export type FileImportJobPayload = Readonly<
  z.infer<typeof FileImportJobProcessValidator>
>

export abstract class FileImportQueueContract {
  /**
   * A new job id, **before** enqueuing.
   *
   * Whoever claims the import needs to write the id in the document in the same
   * operation that closes the door to the second request; if the id only existed
   * after `enqueue`, there would be nothing to write at claim time. The
   * format belongs to the queue because the rule is its own: BullMQ refuses a `jobId` with `:`.
   */
  abstract nextJobId(): string

  abstract enqueue(payload: FileImportJobPayload): Promise<string>

  /**
   * The payload of a job. It is what the socket uses to prove that whoever asked to
   * join the room is the job owner.
   */
  abstract findPayload(jobId: string): Promise<FileImportJobPayload | null>

  abstract close(): Promise<void>
}
