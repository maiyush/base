import type { Worker } from 'bullmq'

/** In-process worker of the image conversion queue. Wired in `bin/server.ts`. */
export abstract class StorageOptimizationWorkerContract {
  abstract start(): Worker<unknown>
  abstract stop(): Promise<void>
}
