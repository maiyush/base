import { ValidatorRules, z } from '#core/validator'

export const CSV_IMPORT_QUEUE_NAME = 'csv-import'

export const CSV_IMPORT_JOB = {
  IMPORT: 'import',
} as const

export type CsvImportJobName =
  (typeof CSV_IMPORT_JOB)[keyof typeof CSV_IMPORT_JOB]

/**
 * The job payload, checked at the worker entry: Redis returns JSON, and the
 * BullMQ type proves nothing about it.
 */
export const CsvImportJobProcessValidator = z.object({
  slug: z.string(),
  actorUserId: z.string(),
  locale: ValidatorRules.jobLocale(),
  /** The raw CSV, in UTF-8. */
  csvContent: z.string(),
  // The worker runs outside the request, so the plan needs to travel in the job: it is what
  // decides which database the rows go into and which room the progress goes to.
  //
  // `null` = **installation**, not "forgot to fill in": an import fired from the
  // installation plan is the common case, not the exception. `storagePrefix` travels
  // along because the import may write files, and without it the key would collide with
  // the installation's.
  workspace: ValidatorRules.jobWorkspace(),
  /**
   * IANA time zone of the importer's browser: a date with time is read in it, as the
   * export wrote it. Absent (old job, client without time zone) = `APP_TIMEZONE`.
   */
  timeZone: z.string().optional(),
})

export type CsvImportJobPayload = Readonly<
  z.infer<typeof CsvImportJobProcessValidator>
>

/** Where the job is, for whoever follows by polling (no socket). */
export type CsvImportJobStatus = {
  state: 'waiting' | 'active' | 'completed' | 'failed' | 'unknown'
  progress: { processed: number; total: number } | null
}

export abstract class CsvImportQueueContract {
  abstract enqueue(payload: CsvImportJobPayload): Promise<string>

  /**
   * Payload of a job by id, or `null` if it does not exist (anymore).
   *
   * It exists so that joining the room can prove ownership: the `jobId` comes from the
   * client, so without checking who requested the import anyone could follow the
   * progress (and the per-row errors) of someone else's import.
   */
  abstract findPayload(jobId: string): Promise<CsvImportJobPayload | null>

  /** Job state and progress, or `null` if it does not exist (anymore). */
  abstract findStatus(jobId: string): Promise<CsvImportJobStatus | null>

  abstract close(): Promise<void>
}
