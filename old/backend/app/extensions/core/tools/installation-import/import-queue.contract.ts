import { ValidatorRules, z } from '#core/validator'

export const IMPORT_QUEUE_NAME = 'installation-import'

export const IMPORT_JOB = {
  APPLY: 'apply',
} as const

/**
 * The `apply` payload, checked at the worker's entry
 * (`QueueWorker.payloadOf`, `backend.md` §4.12).
 *
 * `actor` is whoever fired it: becomes the `creator` of the rows and the owner of the created
 * tables (a job stored before the rename, with `userId`, goes through the
 * `payloadOf` bridge). `workspace` is the target environment, captured on `enqueue`:
 * the worker runs outside the request, and `ScopedCollection` fails closed; without it
 * the job would find no table at all and would not know which database to write to.
 */
export const ImportJobProcessValidator = z.object({
  jobId: z.string(),
  planId: z.string(),
  actorUserId: z.string(),
  locale: ValidatorRules.jobLocale(),
  workspace: ValidatorRules.jobWorkspace(),
})

export type ImportJobPayload = Readonly<
  z.infer<typeof ImportJobProcessValidator>
>

export abstract class ImportQueueContract {
  abstract enqueue(payload: ImportJobPayload): Promise<string>
  abstract close(): Promise<void>
}
