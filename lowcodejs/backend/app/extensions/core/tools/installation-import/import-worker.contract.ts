import type { Worker } from 'bullmq'

export abstract class ImportWorkerContract {
  abstract start(): Worker<unknown>
  abstract stop(): Promise<void>
}
