import { left, right, SETTING_TEST_TARGET } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorSettingTestConnectionPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { MessageKey, Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import IdentifierService from '#services/identifier/identifier.service'
import {
  MailContract,
  type SmtpVerifyResult,
} from '#services/mail/mail.contract'
import { StorageContract } from '#services/storage/storage.contract'

type SettingTestConnectionResult = {
  success: boolean
  message: string
}

type Response = Either<HTTPException, SettingTestConnectionResult>

/** The result of the saved SMTP, as the screen reads it in the requester's language. */
const SMTP_VERIFY = {
  OK: { success: true, message: 'setting.smtp_verify_ok' },
  NOT_CONFIGURED: {
    success: false,
    message: 'setting.smtp_verify_not_configured',
  },
  AUTH_FAILED: { success: false, message: 'setting.smtp_verify_auth_failed' },
  UNREACHABLE: { success: false, message: 'setting.smtp_verify_unreachable' },
} as const satisfies Record<
  SmtpVerifyResult,
  { success: boolean; message: MessageKey }
>

/**
 * The Settings "Testar conexao", over what is **saved**. Without it a wrong
 * S3 or SMTP only showed up on the first upload or e-mail that failed.
 *
 * The storage does the real path: prepares the bucket, writes a
 * tiny file and deletes it -- a read-only credential would pass a
 * HeadBucket and break on upload.
 */
@Service()
export default class AdministratorSettingTestConnectionUseCase {
  constructor(
    private readonly storage: StorageContract,
    private readonly email: MailContract,
    private readonly identifier: IdentifierService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorSettingTestConnectionPayload>,
      WithLocale
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      if (payload.target === SETTING_TEST_TARGET.EMAIL) {
        const verified = SMTP_VERIFY[await this.email.verifyConnection()]
        return right({
          success: verified.success,
          message: t(verified.message),
        })
      }

      return right(await this.probeStorage(t))
    } catch (error) {
      logger.error(
        { err: error },
        '[administrator/settings > test-connection][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_SETTING_TEST_CONNECTION_ERROR',
        ),
      )
    }
  }

  private async probeStorage(
    t: Translate,
  ): Promise<SettingTestConnectionResult> {
    const filename = `.connection-test-${this.identifier.generate()}.txt`
    try {
      await this.storage.ensureReady()
      await this.storage.writeRaw(filename, Buffer.from('ok'), 'text/plain')
      await this.storage.delete(filename)
      return { success: true, message: t('setting.storage_probe_ok') }
    } catch (error) {
      let detail = t('setting.storage_probe_unknown_error')
      if (error instanceof Error && error.message) detail = error.message
      return {
        success: false,
        message: t({ key: 'setting.storage_probe_failed', params: { detail } }),
      }
    }
  }
}
