import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  SetupStepSubmitEmailValidator,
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

type Payload = Merge<
  Readonly<z.infer<typeof SetupStepSubmitEmailValidator>>,
  WithLocale
>

type Response = Either<HTTPException, SetupStepOutput>

const CURRENT_STEP: SetupStep = 'email'

@Service()
export default class SetupStepSubmitEmailUseCase extends SetupStepUseCase {
  // An explicit constructor with `super`: the injection's `design:paramtypes` is only
  // emitted on the decorated class.
  constructor(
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
        EMAIL_PROVIDER_HOST: payload.EMAIL_PROVIDER_HOST,
        EMAIL_PROVIDER_PORT: payload.EMAIL_PROVIDER_PORT,
        EMAIL_PROVIDER_USER: payload.EMAIL_PROVIDER_USER,
        EMAIL_PROVIDER_PASSWORD: payload.EMAIL_PROVIDER_PASSWORD,
        EMAIL_PROVIDER_FROM: payload.EMAIL_PROVIDER_FROM,
      })

      if (!updated.setupCompleted) {
        return left(
          HTTPException.InternalServerError(
            t('setting.setup_complete_failed'),
            'SETUP_STEP_SUBMIT_EMAIL_ERROR',
          ),
        )
      }

      return right(SetupPresenter.step(updated))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[setup/steps > submit-email][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.setup_database_error'),
          'SETUP_STEP_SUBMIT_EMAIL_ERROR',
        ),
      )
    }
  }
}
