import type { JsonObject } from '@lowcodejs/shared'

import type { Locale } from '#core/i18n'
import type { WorkspaceScopeInput } from '#core/tenant-scope'
import { ValidatorRules, z } from '#core/validator'
import { MAIL_TEMPLATES, type MailTemplate } from '#services/mail/mail.contract'

export const MAIL_QUEUE_NAME = 'email'

/** Who receives and in which language: the e-mail goes out in the account's (`i18n.md` §3). */
export type MailRecipient = {
  /** The account: the job checks it is still alive when it runs. */
  readonly id: string
  readonly email: string
  readonly locale: Locale
}

export const MAIL_JOB = {
  SEND: 'send',
} as const

export type MailJobName = (typeof MAIL_JOB)[keyof typeof MAIL_JOB]

export type MailJobPayload = {
  readonly template: MailTemplate
  readonly data: JsonObject
  readonly to: ReadonlyArray<string>
  /** Already in the recipient language: the same `locale` as the body. */
  readonly subject: string
  readonly from?: string
  /** The recipient language (`users.locale`, `i18n.md` §3). */
  readonly locale: Locale
  /**
   * The environment that originated the send, captured in `enqueue`. Decides from which
   * Setting the SMTP comes; each customer uses their own server.
   *
   * In the account e-mail (`enqueueAccountEmail`) it is the plan of
   * `SettingService.accountEmailPlane`, never the request one; `null` is
   * the installation.
   */
  readonly workspace?: WorkspaceScopeInput | null
  /**
   * The account behind each address of `to`, same order. The worker checks them
   * when it runs and drops the address of an account that was trashed since the
   * enqueue (`backend.md` §5.7 item 13). Absent: no account to check.
   */
  readonly recipientIds?: ReadonlyArray<string>
}

/** The AAD of the sealed envelope: it does not open as any other field. */
export const MAIL_SEAL_CONTEXT = 'mail-queue:send'

/**
 * What goes through Redis (`backend.md` §5.7 items 13 and 14). The addresses and
 * the template data (name, code, link) are in `sealed`, encrypted with the
 * application key; the rest is not personal.
 */
export type MailJobStored = {
  readonly template: MailTemplate
  readonly subject: string
  readonly from?: string
  readonly locale: Locale
  readonly workspace?: WorkspaceScopeInput | null
  readonly recipientIds?: ReadonlyArray<string>
  readonly sealed: string
}

/** The content of `sealed`, checked when the worker opens it. */
export const MailEnvelopeValidator = z.object({
  to: z.array(z.string()),
  data: z.looseObject({}),
})

/**
 * The `send` payload checked at the worker entry
 * (`QueueWorker.payloadOf`, `backend.md` §4.12): Redis returns JSON, and the
 * template name becomes a file path EJS executes, so only one from the
 * list passes. `workspace` optional: a job stored before the enqueue captured the
 * plan falls into the installation, as before.
 */
export const MailJobProcessValidator = z.object({
  template: z.enum(MAIL_TEMPLATES),
  subject: z.string(),
  from: z.string().optional(),
  // A job stored before the field falls into the base language.
  locale: ValidatorRules.jobLocale(),
  workspace: ValidatorRules.jobWorkspace().optional(),
  recipientIds: z.array(z.string()).optional(),
  sealed: z.string(),
})

export type MailJobProcessPayload = Readonly<
  z.infer<typeof MailJobProcessValidator>
>

export abstract class MailQueueContract {
  /** Environment e-mail (notification): goes out through the SMTP of the request plan. */
  abstract enqueue(payload: MailJobPayload): Promise<string>
  /**
   * Authentication e-mail of an account, requested by someone who has no session yet
   * (recovery code, password change confirmation, sign-up). It goes out through the
   * SMTP of `SettingService.accountEmailPlane`, never through the request
   * plan.
   *
   * The account is global to the installation (`User` is not scoped), and the SMTP of an
   * environment is edited by whoever has `MANAGE_SETTINGS` in it. Through the request
   * plan, an anonymous user with `x-workspace: W` delivered the code of any
   * account, MASTER included, to the server the admin of W chose.
   */
  abstract enqueueAccountEmail(
    payload: Omit<MailJobPayload, 'workspace'>,
  ): Promise<string>
  abstract close(): Promise<void>
}
