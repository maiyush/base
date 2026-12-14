import type { Worker } from 'bullmq'

/**
 * BullMQ worker of the email queue. Renders the template and sends; if the send
 * returns `success: false`, throws to force the retry (3 attempts with
 * exponential backoff).
 */
export abstract class MailWorkerContract {
  /** Idempotent: repeated calls return the same worker. */
  abstract start(): Worker<unknown>
  abstract stop(): Promise<void>
}
