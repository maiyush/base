import type { MailJobPayload } from './mail-queue.contract'
import { MailQueueContract } from './mail-queue.contract'

/**
 * In-memory mail queue for unit specs (`domain.md` §10): no BullMQ, no Redis.
 * Each job lands in `enqueued` (environment mail) or `accountEmails`
 * (account mail, with no workspace plane), so a spec reads what would have
 * been sent.
 */
export class MailQueueFake extends MailQueueContract {
  readonly enqueued: MailJobPayload[] = []
  readonly accountEmails: Array<Omit<MailJobPayload, 'workspace'>> = []
  closed = false

  enqueue(payload: MailJobPayload): Promise<string> {
    this.enqueued.push(payload)
    return Promise.resolve(`mail-job-${this.enqueued.length}`)
  }

  enqueueAccountEmail(
    payload: Omit<MailJobPayload, 'workspace'>,
  ): Promise<string> {
    this.accountEmails.push(payload)
    return Promise.resolve(`account-mail-job-${this.accountEmails.length}`)
  }

  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}
