import {
  left,
  right,
  DATA_DRIVER,
  type DataDriver,
  SETUP_STEPS,
} from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { DatabaseContract } from '#services/database/database.contract'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type SetupStatusResponse = {
  completed: boolean
  currentStep: string | null
  hasAdmin: boolean
  steps: typeof SETUP_STEPS
  /**
   * The databases the `database` step can offer: Mongo always; Postgres only
   * with `DATA_POSTGRES_URL` on the server. Only for whoever brought the secret.
   */
  availableDataDrivers: DataDriver[]
  /** The already chosen database, or `null` until the `database` step. */
  dataDriver: DataDriver | null
}

type Response = Either<HTTPException, SetupStatusResponse>

type Payload = Merge<
  Readonly<{
    /**
     * The request brought the bootstrap secret. Without it the response only says
     * whether the setup finished.
     */
    authorized: boolean
  }>,
  WithLocale
>

@Service()
export default class SetupStepStatusUseCase {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly settings: SettingRepository,
    private readonly database: DatabaseContract,
    private readonly i18n: I18nService,
  ) {}

  private availableDataDrivers(): DataDriver[] {
    const drivers: DataDriver[] = [DATA_DRIVER.MONGO]
    if (this.database.configured(DATA_DRIVER.POSTGRES))
      drivers.push(DATA_DRIVER.POSTGRES)
    return drivers
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // As the entity, not the raw document: the Setting of an old
      // installation has no `SETUP_CURRENT_STEP` (nor `SETUP_COMPLETED`), and
      // the repository applies the definition default -- the answer used to
      // leave without `currentStep`.
      const setting = await this.settings.findInstanceState()

      const completed = setting?.setupCompleted ?? false

      // An anonymous route on purpose: the frontend needs it to decide between
      // the wizard and the login screen. But only that — the current step and the
      // existence of the MASTER told whoever was looking from outside that the
      // bootstrap window is open and how far it has got, which is the map
      // of where to get in.
      if (!payload.authorized) {
        return right({
          completed,
          currentStep: null,
          hasAdmin: false,
          steps: SETUP_STEPS,
          availableDataDrivers: [],
          dataDriver: null,
        })
      }

      const hasAdmin = await this.userGroup.hasInstallationMaster()

      if (!setting) {
        return right({
          completed: false,
          currentStep: 'admin',
          hasAdmin,
          steps: SETUP_STEPS,
          availableDataDrivers: this.availableDataDrivers(),
          dataDriver: null,
        })
      }

      return right({
        completed,
        currentStep: setting.setupStep,
        hasAdmin,
        steps: SETUP_STEPS,
        availableDataDrivers: this.availableDataDrivers(),
        dataDriver: setting.dataDriver,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[setup/steps > status][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.setup_status_error'),
          'SETUP_STEP_STATUS_ERROR',
        ),
      )
    }
  }
}
