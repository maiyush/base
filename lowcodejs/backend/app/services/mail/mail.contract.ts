import type { JsonObject } from '@lowcodejs/shared'

import type { Locale } from '#core/i18n'

/**
 * The templates that exist in `resources/templates/email/`.
 *
 * The name becomes a file path (`buildTemplate` appends `.ejs` and resolves it
 * from the cwd), and EJS **executes** whatever it opens. As `as const`, the type
 * below makes the compiler refuse a name outside the list, and the runtime guard
 * covers the queue path, which deserializes JSON from Redis and has no type.
 */
export const MAIL_TEMPLATES = [
  'email-change',
  'notification',
  'recovery-code',
  'reset-password-confirmation',
  'sign-up',
  'sign-up-existing',
  'user-account-changed',
  'user-created',
] as const

export type MailTemplate = (typeof MAIL_TEMPLATES)[number]

export type MailOptions = {
  readonly to: ReadonlyArray<string>
  readonly subject: string
  readonly body: string
  readonly from?: string
}

export type MailResult = {
  readonly success: boolean
  readonly message: string
  readonly testUrl?: string | boolean
  /**
   * `false` when trying again changes nothing: unconfigured SMTP, no
   * valid recipient. The queue uses this not to spend the attempts nor the
   * backoff on an error only the configuration solves.
   */
  readonly retryable?: boolean
}

/** What the SMTP "Testar conexão" checks, before writing to the Setting. */
export type SmtpProbeInput = {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: string
}

export type SmtpProbeResult = 'OK' | 'AUTH_FAILED' | 'UNREACHABLE'

/**
 * The `verifyConnection` over the saved SMTP: the probe one plus `NOT_CONFIGURED`.
 * A code, not a sentence: whoever answers the client translates it into their language.
 */
export type SmtpVerifyResult = SmtpProbeResult | 'NOT_CONFIGURED'

// A use-case does not inject this to send e-mail: it enqueues in `mail-queue/`, and the
// worker calls `buildTemplate` + `sendEmail`. A slow or down SMTP does not
// hold the request, and the transient failure gets a retry.
export abstract class MailContract {
  /**
   * Is the name one of the `MAIL_TEMPLATES`? A guard for whoever receives an untyped name.
   * Concrete here: the list belongs to the contract, and the double answers the same as the real one.
   */
  isTemplate(value: string): value is MailTemplate {
    return MAIL_TEMPLATES.some((template) => template === value)
  }

  abstract sendEmail(options: MailOptions): Promise<MailResult>

  /**
   * Opens the connection, negotiates TLS and authenticates (`transporter.verify()`), without
   * sending anything and without keeping the transport.
   */
  abstract probeSmtp(input: SmtpProbeInput): Promise<SmtpProbeResult>

  /**
   * Connects and authenticates on the saved SMTP, without sending anything. It is the "Testar conexao"
   * of Settings: before, the credential error only appeared on the first
   * e-mail that failed, in the queue.
   */
  abstract verifyConnection(): Promise<SmtpVerifyResult>

  /** `locale`: the recipient language (`users.locale`, `i18n.md` §3). */
  abstract buildTemplate(payload: {
    readonly template: MailTemplate
    readonly data: JsonObject
    readonly locale: Locale
  }): Promise<string>
}
