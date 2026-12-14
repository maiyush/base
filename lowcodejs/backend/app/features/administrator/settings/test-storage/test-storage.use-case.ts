import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorSettingTestStoragePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Message } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { Setting } from '#domain/setting/setting.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { settingSecretResendException } from '#features/administrator/settings/_shared.setting-refusal'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import type { S3ProbeResult } from '#services/storage-config/storage-config.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'

type Response = Either<HTTPException, { message: string }>

/** Failure of each `HeadBucket` result; `OK` does not go here. */
const FAILURE: Readonly<
  Record<Exclude<S3ProbeResult, 'OK'>, { message: Message; field: string }>
> = {
  BUCKET_NOT_FOUND: {
    message: 'setting.storage_bucket_not_found',
    field: 'STORAGE_BUCKET',
  },
  ACCESS_DENIED: {
    message: 'setting.storage_access_denied',
    field: 'STORAGE_ACCESS_KEY',
  },
  ENDPOINT_REJECTED: {
    message: 'setting.storage_endpoint_rejected',
    field: 'STORAGE_ENDPOINT',
  },
  UNREACHABLE: {
    message: 'setting.storage_unreachable',
    field: 'STORAGE_ENDPOINT',
  },
}

@Service()
export default class AdministratorSettingTestStorageUseCase {
  constructor(
    private readonly setting: SettingService,
    private readonly storageConfig: StorageConfigContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorSettingTestStoragePayload>,
      WithLocale
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const current = await this.setting.current()
      const endpoint = payload.STORAGE_ENDPOINT || null

      // The same rule as `PUT /setting`: the stored secret does not go to an
      // address that is not the stored one. Without that the test handed the
      // signed credential to any host typed in the form.
      const secret = Setting.restore(current).secretToResend(
        'STORAGE_ENDPOINT',
        endpoint,
        payload,
      )
      if (secret) return left(settingSecretResendException(t, secret))

      const result = await this.storageConfig.probeS3({
        endpoint,
        region: payload.STORAGE_REGION || null,
        bucket: payload.STORAGE_BUCKET,
        accessKey:
          payload.STORAGE_ACCESS_KEY || current.STORAGE_ACCESS_KEY || '',
        secretKey:
          payload.STORAGE_SECRET_KEY || current.STORAGE_SECRET_KEY || '',
      })

      if (result === 'OK')
        return right({ message: t('setting.storage_connection_ok') })

      const failure = FAILURE[result]
      return left(
        HTTPException.UnprocessableEntity(
          t(failure.message),
          'STORAGE_CONNECTION_FAILED',
          { [failure.field]: t(failure.message) },
        ),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/settings > test-storage][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_SETTING_TEST_STORAGE_ERROR',
        ),
      )
    }
  }
}
