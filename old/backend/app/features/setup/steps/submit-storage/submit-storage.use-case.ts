import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  SetupStepSubmitStorageValidator,
  SetupStep,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { SetupStepUseCase } from '#features/setup/_shared.setup-step.base'
import type { SetupStepOutput } from '#features/setup/steps/steps.presenter'
import { SetupPresenter } from '#features/setup/steps/steps.presenter'
import { SettingRepository } from '#repositories/setting/setting.repository'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import { StorageContract } from '#services/storage/storage.contract'

type Payload = Merge<
  Readonly<z.infer<typeof SetupStepSubmitStorageValidator>>,
  WithLocale
>

type Response = Either<HTTPException, SetupStepOutput>

const CURRENT_STEP: SetupStep = 'storage'

@Service()
export default class SetupStepSubmitStorageUseCase extends SetupStepUseCase {
  // An explicit constructor with `super`: the injection's `design:paramtypes` is only
  // emitted on the decorated class.
  constructor(
    private readonly storageService: StorageContract,
    protected readonly setting: SettingService,
    protected readonly settings: SettingRepository,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const guard = await this.openStep(t, CURRENT_STEP)
      if (guard.isLeft()) return left(guard.value)

      const updated = await this.advance(CURRENT_STEP, {
        STORAGE_DRIVER: payload.STORAGE_DRIVER,
        STORAGE_ENDPOINT: payload.STORAGE_ENDPOINT,
        STORAGE_REGION: payload.STORAGE_REGION ?? 'us-east-1',
        STORAGE_BUCKET: payload.STORAGE_BUCKET,
        STORAGE_ACCESS_KEY: payload.STORAGE_ACCESS_KEY,
        STORAGE_SECRET_KEY: payload.STORAGE_SECRET_KEY,
      })

      await this.storageService.ensureReady()

      return right(SetupPresenter.step(updated))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[setup/steps > submit-storage][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.setup_database_error'),
          'SETUP_STEP_SUBMIT_STORAGE_ERROR',
        ),
      )
    }
  }
}
