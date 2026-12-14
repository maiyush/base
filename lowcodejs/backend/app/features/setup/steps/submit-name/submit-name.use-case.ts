import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  SetupStepSubmitNameValidator,
  Workspace,
  Merge,
  SetupStep,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithActor, z } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { SetupStepUseCase } from '#features/setup/_shared.setup-step.base'
import type { SetupStepOutput } from '#features/setup/steps/steps.presenter'
import { SetupPresenter } from '#features/setup/steps/steps.presenter'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import I18nService from '#services/i18n/i18n.service'
import SettingService from '#services/setting/setting.service'
import SlugService from '#services/slug/slug.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Payload = Readonly<
  Merge<z.infer<typeof SetupStepSubmitNameValidator>, WithActor>
>

type StepOutput = Merge<
  SetupStepOutput,
  {
    /** Slug of the default environment, for the screen to confirm the URL that was generated. */
    defaultWorkspace: string | null
  }
>

type Response = Either<HTTPException, StepOutput>

const CURRENT_STEP: SetupStep = 'name'

/** Used when the name leaves no usable character in the slug. */
const FALLBACK_SLUG = 'default'

@Service()
export default class SetupStepSubmitNameUseCase extends SetupStepUseCase {
  // An explicit constructor with `super`: the injection's `design:paramtypes` is only
  // emitted on the decorated class.
  constructor(
    protected readonly setting: SettingService,
    protected readonly settings: SettingRepository,
    private readonly slug: SlugService,
    private readonly workspace: WorkspaceService,
    private readonly workspaces: WorkspaceRepository,
    private readonly i18n: I18nService,
  ) {
    super()
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const guard = await this.openStep(t, CURRENT_STEP)
      if (guard.isLeft()) return left(guard.value)

      const updated = await this.advance(CURRENT_STEP, {
        SYSTEM_NAME: payload.SYSTEM_NAME,
        LOCALE: payload.LOCALE,
      })

      const workspace = await this.ensureDefaultWorkspace(payload)

      return right({
        ...SetupPresenter.step(updated),
        defaultWorkspace: workspace?.slug ?? null,
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[setup/steps > submit-name][error]')
      return left(
        HTTPException.InternalServerError(
          t('setting.setup_database_error'),
          'SETUP_STEP_SUBMIT_NAME_ERROR',
        ),
      )
    }
  }

  /**
   * The installation becomes the default environment, with the name the operator has just
   * given. It is the right step for that: at the `admin` step `SYSTEM_NAME` is still the
   * schema default, and the environment would be born called "LowCodeJs".
   *
   * A failure here does **not** bring down the setup; the MASTER already exists and the wizard needs to
   * go on. The default environment seeder tries again on the next boot.
   */
  private async ensureDefaultWorkspace(
    payload: Payload,
  ): Promise<Workspace | null> {
    try {
      const taken = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.workspaces.slugs(),
      )

      // The environment name is what the operator typed for it; without that, the
      // system's. The slug comes from the **environment** name, and not the system's: it is the
      // environment that becomes a URL segment and a database name.
      const name = payload.WORKSPACE_NAME?.trim() || payload.SYSTEM_NAME

      return await this.workspace.ensureDefault({
        owner: payload.actor.id,
        name,
        slug: this.slug.unique(name, taken, FALLBACK_SLUG),
      })
    } catch (error) {
      logger.error(
        { err: error },
        '[setup/steps > submit-name][default-workspace]',
      )
      return null
    }
  }
}
