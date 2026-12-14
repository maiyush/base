import type { Worker } from 'bullmq'

/**
 * BullMQ worker of the file migration between storage drivers. Copies in
 * batches, emits progress through the `/storage-migration` namespace and handles the
 * old driver cleanup job.
 */
export abstract class StorageMigrationWorkerContract {
  /** Idempotent: repeated calls return the same worker. */
  abstract start(): Worker<unknown>
  abstract stop(): Promise<void>
}
