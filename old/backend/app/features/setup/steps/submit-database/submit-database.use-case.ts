import { left, right, type DataDriver } from '@lowcodejs/shared'
import type {
  Either,
  SetupStepSubmitDatabaseValidator,
  Merge,
  SetupStep,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { dataDriverChoiceException } from '#features/setup/_shared.setup-refusal'
import { SetupStepUseCase } from '#features/setup/_shared.setup-step.base'
import type { SetupStepOutput } from '#features/setup/steps/steps.presenter'
import { SetupPresenter } from '#features/setup/steps/steps.presenter'
import { SettingRepository } from '#repositories/setting/setting.repository'
import DataDriverConfigService from '#services/data-driver-config/data-driver-config.service'
import { DatabaseContract } from '#services/database/database.contract'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'

type Payload = Merge<
  Readonly<z.infer<typeof SetupStepSubmitDatabaseValidator>>,
  WithLocale
>

type StepOutput = Merge<
  SetupStepOutput,
  {
    /** What was stored — immutable from here on. */
    dataDriver: DataDriver
  }
>

type Response = Either<HTTPException, StepOutput>

const CURRENT_STEP: SetupStep = 'database'

/**
 * The wizard `database` step: where the data tables will live.
 *
 * It comes after `name` (which creates the default environment) and before any
 * table exists. Postgres is only accepted with the pool open
 * (`DATA_POSTGRES_URL`): the choice is the operator's, the connection is the `.env`'s.
 * Stored once, the choice does not change — there is no migration from one database to the
 * other, and an existing installation is Mongo (migration 60).
 */
@Service()
export default class SetupStepSubmitDatabaseUseCase extends SetupStepUseCase {
  // An explicit constructor with `super`: the injection's `design:paramtypes` is only
  // emitted on the decorated class.
  constructor(
    protected readonly setting: SettingService,
    protected readonly settings: SettingRepository,
    private readonly database: DatabaseContract,
    private readonly config: DataDriverConfigService,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  /**
   * Writes the choice once. First the conditional write, so two concurrent
   * submissions do not both write and the second one sees nothing to claim;
   * then the `Setting` decides on what is stored: the same choice again is
   * idempotent (the step may fail after writing and the retry must pass), a
   * different one is refused. No installation document yet (the `admin` step
   * always creates it; a guard) takes the choice as it comes.
   */
  private async chooseDataDriver(
    t: Translate,
    driver: DataDriver,
  ): Promise<Either<HTTPException, null>> {
    if (await this.settings.claimDataDriver(driver)) return right(null)

    const instance = await this.settings.findInstanceState()
    if (instance) {
      const choice = instance.chooseDataDriver(driver)
      if (choice.isLeft())
        return left(dataDriverChoiceException(t, choice.value))
      if (choice.value === 'kept') return right(null)
    }

    await this.settings.recordDataDriver(driver)
    return right(null)
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const guard = await this.openStep(t, CURRENT_STEP)
      if (guard.isLeft()) return left(guard.value)

      // Only Postgres can be missing: Mongo is the system database, always open.
      if (!this.database.configured(payload.DATA_DRIVER)) {
        return left(
          HTTPException.UnprocessableEntity(
            t('setting.data_driver_unavailable'),
            'DATA_DRIVER_UNAVAILABLE',
            { DATA_DRIVER: t('setting.field_error_postgres_unavailable') },
          ),
        )
      }

      // Does the database answer? Better to find out now than at the first table —
      // and **before** storing the choice, which is immutable: with Postgres
      // down the already stored choice made every resend fall into 409, and the
      // wizard had no way out.
      if (!(await this.database.pingDriver(payload.DATA_DRIVER))) {
        return left(
          HTTPException.ServiceUnavailable(
            t('setting.data_driver_unreachable'),
            'DATA_DRIVER_UNREACHABLE',
          ),
        )
      }

      const chosen = await this.chooseDataDriver(t, payload.DATA_DRIVER)
      if (chosen.isLeft()) return left(chosen.value)
      // The facade memoizes the choice; from here on every store opens on the right driver.
      this.config.reset()

      const updated = await this.advance(CURRENT_STEP, {})

      return right({
        ...SetupPresenter.step(updated),
        dataDriver: payload.DATA_DRIVER,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[setup/steps > submit-database][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.setup_database_error'),
          'SETUP_STEP_SUBMIT_DATABASE_ERROR',
        ),
      )
    }
  }
}
