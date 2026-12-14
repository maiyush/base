import { join } from 'node:path'

import { RichText } from '@lowcodejs/shared'
import { Email } from '@lowcodejs/shared'
import type { Setting, JsonObject } from '@lowcodejs/shared'
import ejs from 'ejs'
import { Service } from 'fastify-decorators'
import nodemailer from 'nodemailer'
import type {
  Mail,
  SMTPSentMessageInfo,
  SMTPTransportOptions,
} from 'nodemailer'

import type { Locale } from '#core/i18n'
import { logger } from '#core/logger'
import { Origins } from '#core/origin'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import { Env } from '#start/env'

import {
  MailContract,
  type MailOptions,
  type MailResult,
  type MailTemplate,
  type SmtpProbeInput,
  type SmtpProbeResult,
  type SmtpVerifyResult,
} from './mail.contract'

type EmailSettingSource = Pick<
  Setting,
  | 'EMAIL_PROVIDER_HOST'
  | 'EMAIL_PROVIDER_PORT'
  | 'EMAIL_PROVIDER_USER'
  | 'EMAIL_PROVIDER_PASSWORD'
  | 'EMAIL_PROVIDER_FROM'
>

type NodemailerTransportConfig = {
  host: string
  port: number
  secure: boolean
  requireTLS: boolean
  auth: { user: string; pass: string }
}

/**
 * The SMTP transport. `ReturnType<typeof createTransport>` took the last
 * overload, `Mail<any, any>`, and the send result arrived as `any`.
 */
type SmtpTransporter = Mail<SMTPSentMessageInfo, SMTPTransportOptions>

/** Cap of stored transports: one per SMTP configuration (one per environment). */
const MAX_TRANSPORTERS = 20

@Service()
export default class NodemailerMailService extends MailContract {
  /**
   * One transport per configuration. Creating one per e-mail opened a new connection and
   * TLS handshake on each send -- in a batch dispatch, one per
   * recipient. The key is the configuration itself: the SMTP changed in the Setting,
   * another one is born.
   */
  private readonly transporters = new Map<string, SmtpTransporter>()

  constructor(
    private readonly setting: SettingService,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  private transporterFor(config: NodemailerTransportConfig): SmtpTransporter {
    const key = JSON.stringify(config)
    const cached = this.transporters.get(key)
    if (cached) return cached

    if (this.transporters.size >= MAX_TRANSPORTERS) {
      const [oldestKey, oldest] = this.transporters.entries().next().value ?? []
      if (oldestKey !== undefined) this.transporters.delete(oldestKey)
      oldest?.close()
    }

    const transporter = nodemailer.createTransport(config)
    this.transporters.set(key, transporter)
    return transporter
  }

  /**
   * Transporter config, or `null` when an essential credential is missing
   * (HOST / PORT / USER / PASSWORD). There is no e-mail env var: the MASTER edits it
   * through the `/settings` UI and the service reads it on each send.
   */
  private buildTransportConfig(
    setting: EmailSettingSource,
  ): NodemailerTransportConfig | null {
    const host = setting.EMAIL_PROVIDER_HOST
    const port = setting.EMAIL_PROVIDER_PORT
    const user = setting.EMAIL_PROVIDER_USER
    const pass = setting.EMAIL_PROVIDER_PASSWORD

    if (!host) return null
    if (!port) return null
    if (!user) return null
    if (!pass) return null

    return this.transportConfig(host, port, user, pass)
  }

  /** The SMTP transport: implicit TLS only on 465, STARTTLS required on the others. */
  private transportConfig(
    host: string,
    port: number,
    user: string,
    pass: string,
  ): NodemailerTransportConfig {
    return {
      host,
      port,
      secure: port === 465,
      requireTLS: true,
      auth: { user, pass },
    }
  }

  /** Sender address, with fallback to the SMTP user. */
  private resolveFrom(setting: EmailSettingSource): string | null {
    if (setting.EMAIL_PROVIDER_FROM) return setting.EMAIL_PROVIDER_FROM
    if (setting.EMAIL_PROVIDER_USER) return setting.EMAIL_PROVIDER_USER
    return null
  }

  async probeSmtp(input: SmtpProbeInput): Promise<SmtpProbeResult> {
    // Without the transport cache: the probe tests a credential not yet
    // saved, with its own 10 s cap.
    const transporter = nodemailer.createTransport({
      ...this.transportConfig(
        input.host,
        input.port,
        input.user,
        input.password,
      ),
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    })

    try {
      await transporter.verify()
      return 'OK'
    } catch (error) {
      // Only the code comes out of here: the SMTP server response does not go back to the
      // screen, and the test does not become an internal network probe with a service banner.
      if (Reflect.get(Object(error), 'code') === 'EAUTH') return 'AUTH_FAILED'
      return 'UNREACHABLE'
    } finally {
      transporter.close()
    }
  }

  async verifyConnection(): Promise<SmtpVerifyResult> {
    const setting = await this.setting.current()
    let transportConfig: NodemailerTransportConfig | null = null
    if (setting) transportConfig = this.buildTransportConfig(setting)
    if (!transportConfig) return 'NOT_CONFIGURED'

    try {
      await this.transporterFor(transportConfig).verify()
      return 'OK'
    } catch (error) {
      // Only a coarse status goes back, as in `probeSmtp`: the host is
      // workspace-editable, and the raw error (ECONNREFUSED vs timeout vs the
      // greeting line of whatever answered) mapped ports and fingerprinted
      // services of the internal network. The detail stays in the log.
      logger.warn({ err: error }, '[email > verify-connection][error]')
      if (Reflect.get(Object(error), 'code') === 'EAUTH') return 'AUTH_FAILED'
      return 'UNREACHABLE'
    }
  }

  async sendEmail(options: MailOptions): Promise<MailResult> {
    // SMTP is environment configuration: each customer uses their own server.
    const setting = await this.setting.current()
    if (!setting) {
      logger.warn(
        '[NodemailerMailService] SMTP nao configurado (nenhum documento Setting)',
      )
      return {
        success: false,
        message: 'SMTP nao configurado',
        retryable: false,
      }
    }

    const transportConfig = this.buildTransportConfig(setting)
    if (!transportConfig) {
      logger.warn(
        '[NodemailerMailService] SMTP nao configurado (credenciais ausentes em Setting)',
      )
      return {
        success: false,
        message: 'SMTP nao configurado',
        retryable: false,
      }
    }

    const validEmails = options.to.filter((email) => Email.isValid(email))
    if (validEmails.length === 0) {
      return {
        success: false,
        message: 'Nenhum email valido fornecido',
        retryable: false,
      }
    }

    try {
      const transporter = this.transporterFor(transportConfig)

      const from = options.from ?? this.resolveFrom(setting) ?? undefined

      const result = await transporter.sendMail({
        from,
        to: validEmails.join(', '),
        subject: options.subject,
        html: options.body,
        // Linear tag strip: the body can come from a table script with any
        // length, and `/<[^>]*>/g` was O(n²) on a run of `<`, outside the
        // sandbox time limit.
        text: RichText.stripTags(options.body, ''),
      })

      let testUrl: string | boolean | undefined
      if (!Env.isProduction()) {
        const url = nodemailer.getTestMessageUrl(result)
        if (url) testUrl = url
      }

      return {
        success: true,
        message: 'Email enviado com sucesso',
        testUrl,
      }
    } catch (error: unknown) {
      logger.error({ err: error }, 'Erro ao enviar email:')
      return {
        success: false,
        // The SMTP detail (host, server response) stays only in the log above.
        message:
          'Erro ao enviar email. Confira host, porta e credenciais do SMTP.',
      }
    }
  }

  async buildTemplate(payload: {
    readonly template: MailTemplate
    readonly data: JsonObject
    readonly locale: Locale
  }): Promise<string> {
    // The type already refuses a name outside the list at compile time, but the
    // queue path arrives as JSON from Redis, untyped. Without this guard,
    // `../../_storage/<chave>` would render as EJS a file sent by
    // upload -- and EJS executes what it opens.
    if (!this.isTemplate(payload.template)) {
      throw new Error(
        `Template de email desconhecido: ${String(payload.template)}`,
      )
    }

    const file = join(
      process.cwd(),
      'resources',
      'templates',
      'email',
      payload.template.concat('.ejs'),
    )
    // `platformUrl` belongs to the renderer, never to the caller: it is through it that
    // `notification.ejs` decides what becomes a button. It comes last so the
    // caller (the sandbox sends the script `data`) cannot overwrite it.
    // The language and the translation too: the template writes `t('mail.<chave>')`.
    return await ejs.renderFile(file, {
      ...payload.data,
      platformUrl: Origins.clientUrl(),
      locale: payload.locale,
      t: this.i18n.translator(payload.locale),
    })
  }
}
