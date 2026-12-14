import type { JsonObject } from '@lowcodejs/shared'

import type { Locale } from '#core/i18n'

import {
  MailContract,
  type MailOptions,
  type MailResult,
  type MailTemplate,
  type SmtpProbeInput,
  type SmtpProbeResult,
  type SmtpVerifyResult,
} from './mail.contract'

type MailFakeOptions = {
  /** Answers like a workspace with no SMTP saved: no send, no retry. */
  readonly unconfigured?: boolean
  readonly probe?: SmtpProbeResult
}

const UNCONFIGURED: MailResult = {
  success: false,
  message: 'SMTP nao configurado',
  retryable: false,
}

/**
 * In-memory mail for unit specs (`backend.md` §5.3): keeps what was sent in
 * `sent` and answers with the same `MailResult` shapes as the SMTP service,
 * so a use-case spec asserts on the message instead of mocking nodemailer.
 */
export class MailFake extends MailContract {
  readonly sent: MailOptions[] = []
  readonly probes: SmtpProbeInput[] = []

  constructor(private readonly options: MailFakeOptions = {}) {
    super()
  }

  sendEmail(options: MailOptions): Promise<MailResult> {
    if (this.options.unconfigured) return Promise.resolve(UNCONFIGURED)
    this.sent.push(options)
    return Promise.resolve({
      success: true,
      message: 'Email enviado com sucesso',
    })
  }

  probeSmtp(input: SmtpProbeInput): Promise<SmtpProbeResult> {
    this.probes.push(input)
    return Promise.resolve(this.options.probe ?? 'OK')
  }

  verifyConnection(): Promise<SmtpVerifyResult> {
    if (this.options.unconfigured) return Promise.resolve('NOT_CONFIGURED')
    return Promise.resolve('OK')
  }

  buildTemplate(payload: {
    readonly template: MailTemplate
    readonly data: JsonObject
    readonly locale: Locale
  }): Promise<string> {
    return Promise.resolve(
      `${payload.template}:${payload.locale}:${JSON.stringify(payload.data)}`,
    )
  }
}
