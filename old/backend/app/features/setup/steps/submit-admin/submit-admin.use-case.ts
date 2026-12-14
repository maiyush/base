import { left, right, ROLE, SETUP_STEPS } from '@lowcodejs/shared'
import type {
  SetupStepSubmitAdminValidator,
  Either,
  User as UserRecord,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale, z } from '#core/validator'
import { Setting } from '#domain/setting/setting.entity'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { setupStepException } from '#features/setup/_shared.setup-refusal'
import { SetupPresenter } from '#features/setup/steps/steps.presenter'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Payload = Merge<
  Readonly<
    Omit<z.infer<typeof SetupStepSubmitAdminValidator>, 'confirmPassword'>
  >,
  WithLocale
>

type SetupAdminOutput = {
  completed: boolean
  currentStep: string | null
  hasAdmin: boolean
  steps: typeof SETUP_STEPS
  user: UserRecord
}

type Response = Either<HTTPException, SetupAdminOutput>

/**
 * What the write touched, for the undo: whether this call claimed the step,
 * and the account's id (set right before its insert).
 */
type SubmitAdminTrail = {
  claimed: boolean
  accountId: string | null
}

@Service()
export default class SetupStepSubmitAdminUseCase {
  constructor(
    private readonly passwordService: PasswordContract,
    private readonly userGroup: UserGroupService,
    private readonly authority: UserGroupAuthorityService,
    private readonly settings: SettingRepository,
    private readonly users: UserRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Creates the MASTER account and moves the wizard past `admin`.
   *
   * Compensation (decision #69, Mongo without a transaction): claims the
   * step, then inserts the account; a `left` or a throw after the claim
   * removes the account, when it was stored, and gives the step back to
   * `admin` (`undo`), so the operator can try again.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    const trail: SubmitAdminTrail = { claimed: false, accountId: null }
    try {
      // The entity, not the raw document: an old Setting without `SETUP_*`
      // gets the definition defaults (`admin`, `false`).
      const instance = await this.settings.findInstanceState()
      if (instance) {
        const open = instance.openStep('admin')
        if (open.isLeft()) return left(setupStepException(t, open.value))
      }

      const existingUser = await this.users.activeEmailTaken(payload.email)
      if (existingUser) {
        return left(
          HTTPException.Conflict(
            t('setting.user_already_exists'),
            'USER_ALREADY_EXISTS',
            {
              email: t('setting.field_error_email_in_use'),
            },
          ),
        )
      }

      // The step is claimed **before** the account is born, in a conditional
      // update: the checks above are reads, and two simultaneous
      // submissions (double click, two tabs) passed both and created
      // two MASTERs. Only one request manages to move `admin -> next`; the
      // other finds the step already advanced and stops here.
      //
      // An installation without a Setting is born with the definition
      // defaults (`admin`) before the conditional write looks for it.
      //
      // The account that is not born (refusal or failure) undoes the claim
      // (`undo`), and the operator can try again.
      const result = await this.transaction.run<
        HTTPException,
        SetupAdminOutput
      >(async () => {
        const claimed = await this.settings.claimAdminStep(
          Setting.nextStep('admin'),
        )
        if (!claimed) {
          return left(
            HTTPException.Conflict(
              t('setting.setup_admin_in_progress'),
              'SETUP_ADMIN_IN_PROGRESS',
            ),
          )
        }
        trail.claimed = true

        const created = await this.createMaster(t, payload, trail)
        if (created.isLeft()) return left(created.value)

        // The default environment is **not** born here: at this step `SYSTEM_NAME`
        // is still the schema default, and the environment inherits the
        // installation's name. It is created at the `name` step, right after, which is
        // where the operator types that name and sees the warning that the installation
        // will become that environment.

        return right({
          ...SetupPresenter.step(claimed),
          user: created.value,
        })
      })
      if (result.isLeft()) await this.undo(trail)
      return result
    } catch (error) {
      await this.undo(trail)
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[setup/steps > submit-admin][error]')
      return left(this.failure(t))
    }
  }

  /**
   * Undoes a submission that failed after the claim: the account goes, when
   * it was stored, and the step goes back to `admin`. Best effort: a failure
   * here is logged, and the answer stays the one of the original failure.
   */
  private async undo(trail: SubmitAdminTrail): Promise<void> {
    if (!trail.claimed) return
    try {
      if (trail.accountId) await this.users.deleteById(trail.accountId)
      await this.settings.saveSetupProgress({ SETUP_CURRENT_STEP: 'admin' })
    } catch (error) {
      logger.error(
        { err: error },
        '[setup/steps > submit-admin][undo] incompleto',
      )
    }
  }

  /**
   * Creates the MASTER account with the step already claimed. The refusal comes back as
   * `left` and the failure goes up; in both cases `execute` undoes the step
   * claim. The account's id goes on the trail right before its insert.
   */
  private async createMaster(
    t: Translate,
    payload: Payload,
    trail: SubmitAdminTrail,
  ): Promise<Either<HTTPException, UserRecord>> {
    if (await this.authority.hasInstallationMaster()) {
      return left(
        HTTPException.Conflict(
          t('setting.master_already_exists'),
          'MASTER_ALREADY_EXISTS',
        ),
      )
    }

    const passwordHash = await this.passwordService.hash(payload.password)

    // The MASTER account is born in the **installation**, and not inside an environment: it is
    // from the installation that the super admin authority comes (`instanceClosure`
    // resolves `user.group` in `workspace: null`), and it is what allows creating,
    // archiving and entering any environment afterwards.
    const masterGroup = await this.userGroup.systemGroup(null, ROLE.MASTER)

    const created = User.create({
      id: this.users.nextId(),
      name: payload.name,
      email: payload.email,
      password: passwordHash,
      group: masterGroup._id,
    })
    // The MASTER group is materialized above: a missing one is a defect.
    if (created.isLeft()) return left(this.failure(t, created.value.code))

    trail.accountId = created.value.id
    await this.users.create(created.value)

    const account = await this.users.detail(created.value.id)
    if (!account) return left(this.failure(t, 'account gone after the insert'))

    return right(account)
  }

  /**
   * The answer of a defect: the record read or written just before is gone.
   * The same 500 the `catch` gives, logged under the same tag.
   */
  private failure(t: Translate, cause?: string): HTTPException {
    if (cause) logger.error({ cause }, '[setup/steps > submit-admin][error]')
    return HTTPException.InternalServerError(
      t('setting.setup_admin_error'),
      'SETUP_STEP_SUBMIT_ADMIN_ERROR',
    )
  }
}
