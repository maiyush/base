import { createHash } from 'node:crypto'

import { Service } from 'fastify-decorators'

import { DateContract } from '#services/date/date.contract'
import {
  MAIL_JOB,
  MAIL_SEAL_CONTEXT,
  MailEnvelopeValidator,
  type MailJobPayload,
  type MailJobStored,
} from '#services/mail-queue/mail-queue.contract'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'

const MINUTE_MS = 60_000

/** What the worker gets back from the envelope. */
export type OpenedMail = {
  readonly to: ReadonlyArray<string>
  readonly data: unknown
}

/**
 * The job of the mail queue, both ways: the producer builds what goes to Redis
 * and the worker opens it (`backend.md` §5.7 items 13 and 14).
 *
 * - **No personal data in Redis.** Addresses and template data go in an
 *   envelope sealed with the application key; the job in the clear only
 *   has the template, the subject, the language and the plane.
 * - **Idempotent.** The id derives from the send itself (a hash of what the
 *   e-mail says and to whom), plus the minute: a repeated enqueue of the same
 *   send (retry of the caller, double click) lands on the same job and BullMQ
 *   ignores it, while the same message asked again later goes out.
 */
@Service()
export default class MailJobService {
  constructor(
    private readonly crypto: SecretCryptoContract,
    private readonly date: DateContract,
  ) {}

  build(payload: MailJobPayload): { jobId: string; stored: MailJobStored } {
    const { to, data, recipientIds, ...clear } = payload

    const stored: MailJobStored = {
      ...clear,
      recipientIds,
      sealed: this.crypto.encrypt(
        JSON.stringify({ to, data }),
        MAIL_SEAL_CONTEXT,
      ),
    }

    return { jobId: this.jobId(payload), stored }
  }

  /** `null` when the envelope does not open (other key, tampered): no retry fixes it. */
  open(stored: Pick<MailJobStored, 'sealed'>): OpenedMail | null {
    const plain = this.crypto.decrypt(stored.sealed, MAIL_SEAL_CONTEXT)
    if (plain === null) return null

    const parsed: unknown = JSON.parse(plain)
    return MailEnvelopeValidator.parse(parsed)
  }

  /** `-` as the separator: BullMQ refuses `:` in a custom id. */
  private jobId(payload: MailJobPayload): string {
    const digest = createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex')
      .slice(0, 32)
    const bucket = Math.floor(this.date.now().getTime() / MINUTE_MS)

    return `${MAIL_JOB.SEND}-${digest}-${bucket}`
  }
}
