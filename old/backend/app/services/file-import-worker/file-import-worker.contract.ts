import type {
  Either,
  TableImportFailure,
  TTableImportStep,
} from '@lowcodejs/shared'
import type { Worker } from 'bullmq'

import type { Locale } from '#core/i18n'
import type { JobFailure } from '#services/queue-worker/queue-worker.service'

export type FileImportProgress = {
  readonly step: TTableImportStep
  readonly processed: number
  readonly total: number
  readonly errors: number
}

export type FileImportRunInput = {
  readonly importId: string
  readonly actorUserId: string
  /** The owner language (`users.locale`): that of the report and of the refusal. */
  readonly locale: Locale
  /** Called on every step change and every row batch. */
  readonly onProgress: (progress: FileImportProgress) => void
}

export type FileImportRunResult = {
  tableId: string
  tableSlug: string
  imported: number
  /**
   * How many rows failed **in total**. It is not `failures.length`: the report
   * stops growing at a cap, and the count cannot stop along with it.
   */
  failed: number
  total: number
  failures: TableImportFailure[]
}

/**
 * Runs one import: the table, the fields, the related tables and the records. It is
 * the `WorkspaceTableImportRunUseCase`, handed to the worker by the composition root
 * (`bin/server.ts`): the orchestration lives with the use-cases, and a service does
 * not import a feature.
 */
export type FileImportRun = (
  input: FileImportRunInput,
) => Promise<Either<JobFailure, FileImportRunResult>>

/**
 * BullMQ worker of the table import from a file. Runs each job through the
 * `run` it is started with, and emits progress through the
 * `/table-file-import` namespace.
 */
export abstract class FileImportWorkerContract {
  /** Idempotent: repeated calls return the same worker (and keep the first `run`). */
  abstract start(run: FileImportRun): Worker<unknown>
  abstract stop(): Promise<void>
}
