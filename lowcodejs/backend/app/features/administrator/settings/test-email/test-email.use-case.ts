import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorSettingTestEmailPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { Setting } from '#domain/setting/setting.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import { MailContract } from '#services/mail/mail.contract'
import SettingService from '#services/setting/setting.service'

type Response = Either<HTTPException, { message: string }>

@Service()
export default class AdministratorSettingTestEmailUseCase {
  constructor(
    private readonly setting: SettingService,
    private readonly email: MailContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<AdministratorSettingTestEmailPayload>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const current = await this.setting.current()

      // The same rule as `PUT /setting`: the stored password only goes to the stored
      // host.
      const secret = Setting.restore(current).secretToResend(
        'EMAIL_PROVIDER_HOST',
        payload.EMAIL_PROVIDER_HOST,
        payload,
      )
      if (secret)
        return left(
          HTTPException.UnprocessableEntity(
            t('setting.storage_secret_required_on_endpoint_change'),
            'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
            {
              [secret]: t('setting.storage_secret_required_on_endpoint_change'),
            },
          ),
        )

      const password =
        payload.EMAIL_PROVIDER_PASSWORD || current.EMAIL_PROVIDER_PASSWORD
      if (!password)
        return left(
          HTTPException.UnprocessableEntity(
            t('setting.email_password_required'),
            'EMAIL_PASSWORD_REQUIRED',
            { EMAIL_PROVIDER_PASSWORD: t('setting.email_password_required') },
          ),
        )

      const result = await this.email.probeSmtp({
        host: payload.EMAIL_PROVIDER_HOST,
        port: payload.EMAIL_PROVIDER_PORT,
        user: payload.EMAIL_PROVIDER_USER,
        password,
      })

      if (result === 'OK')
        return right({ message: t('setting.smtp_connection_ok') })

      if (result === 'AUTH_FAILED')
        return left(
          HTTPException.UnprocessableEntity(
            t('setting.email_credentials_refused'),
            'EMAIL_CONNECTION_FAILED',
            {
              EMAIL_PROVIDER_USER: t('setting.email_credentials_refused'),
            },
          ),
        )

      return left(
        HTTPException.UnprocessableEntity(
          t('setting.email_connection_failed'),
          'EMAIL_CONNECTION_FAILED',
          {
            EMAIL_PROVIDER_HOST: t('setting.email_connection_failed'),
          },
        ),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/settings > test-email][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_SETTING_TEST_EMAIL_ERROR',
        ),
      )
    }
  }
}
