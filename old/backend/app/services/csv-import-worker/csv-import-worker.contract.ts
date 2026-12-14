import type { Worker } from 'bullmq'

/**
 * BullMQ worker of the CSV import. Reads the file, coerces each cell by the field
 * type, creates the rows and emits progress through the `/csv-import` namespace.
 */
export abstract class CsvImportWorkerContract {
  /** Idempotent: repeated calls return the same worker. */
  abstract start(): Worker<unknown>
  abstract stop(): Promise<void>
}
