import { left, right, type Either, ROLE } from '@lowcodejs/shared'
import type {
  AuthenticationSessionSignUpValidator,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale, z } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import { User } from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'

/**
 * No body: the response is the same for a new account and for an already
 * registered e-mail (`docs/DECISIONS.md` #14).
 */
type Response = Either<HTTPException, null>
type Payload = Merge<
  Readonly<z.infer<typeof AuthenticationSessionSignUpValidator>>,
  WithLocale
>

@Service()
export default class AuthenticationSessionSignUpUseCase {
  constructor(
    private readonly emailQueue: MailQueueContract,
    private readonly passwordService: PasswordContract,
    private readonly userGroup: UserGroupService,
    private readonly workspaces: WorkspaceRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly users: UserRepository,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Creates the account and its membership in the default environment, then
   * sends the welcome mail.
   *
   * Compensation (decision #69, Mongo without a transaction): writes the
   * account, tries the membership; a `left` or a throw after the account's
   * insert deletes its memberships and the account (`undo`), so the e-mail does
   * not stay stuck on an account without access to anything.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    // The account inserted, for the undo; set right before the insert.
    let createdId: string | null = null
    try {
      // The `email_unique` index is total (no trash filter): an e-mail in the
      // trash also blocks the registration, and the refusal comes from here, and not from the
      // database's E11000.
      //
      // An already registered e-mail answers like a new one, so the sign-up does not reveal
      // who has an account (`docs/DECISIONS.md` #14, `backend.md` §4.10); the owner
      // of the account receives the notice that someone tried.
      //
      // The bcrypt hash runs before the branch, on both sides: it is the slow
      // step (cost 12, hundreds of ms), and only the new account paid it, so
      // the response time told which e-mails already had an account.
      const passwordHash = await this.passwordService.hash(payload.password)

      if (await this.users.emailTaken(payload.email)) {
        await this.warnExistingAccount(payload)
        return right(null)
      }

      // Sign-up is anonymous, so the request falls into the installation plane, but
      // the account has to be born **inside** the default environment, which is where
      // all domain data lives. The group too: migration 38 copied the groups
      // of the installation to the environment, and it is the copy the membership references.
      // `Workspace` does not carry the scope plugin, so the default lookup
      // works from any plane.
      const workspace = await this.workspaces.findActiveDefault()

      // The account belongs to the **installation**, and `user.group` is an installation ref: it is
      // always the REGISTERED from there, even when it is born inside the default
      // environment. Storing the environment's copy there polluted the instance closure --
      // see the invariant note in `services/workspace/`.
      //
      // `installationGroupIdFor`, and not `systemGroup`: this is the **public**
      // sign-up, and `systemGroup` goes through `ensureSystemGroups`, which
      // rewrites name/description and gives back a permission revoked by hand on the four
      // groups. Here reading is enough; materializing only happens if there is none.
      // Since it never comes back empty, there is also no longer the "group not
      // found" path nor the separate branch of the installation without a default environment.
      const accountGroupId = await this.userGroup.installationGroupIdFor(null)

      // The authority **inside** the environment is another thing, and lives in the membership:
      // it is that environment's REGISTERED copy that counts there.
      let membershipGroupId: string | null = null
      if (workspace) {
        const systemGroup = await this.userGroup.systemGroup(
          workspace.id,
          ROLE.REGISTERED,
        )
        membershipGroupId = systemGroup._id
      }

      // The membership that fails undoes the account: Postgres by the unit of
      // work, Mongo by `undo`.
      const account = await this.transaction.run<HTTPException, null>(
        async () => {
          // The installation group is never empty (`installationGroupIdFor`
          // materializes one): a refusal here is a defect.
          const born = User.create({
            id: this.users.nextId(),
            name: payload.name,
            email: payload.email,
            password: passwordHash,
            group: accountGroupId,
            // The account is born in the language of the screen where it was created.
            locale: payload.locale,
          })
          if (born.isLeft())
            return left(
              HTTPException.InternalServerError(
                t('common.server_error'),
                'AUTHENTICATION_SESSION_SIGN_UP_ERROR',
              ),
            )

          const created = born.value
          createdId = created.id
          await this.users.create(created)

          // Without the membership the environment group closure comes back empty
          // (`workspaceClosure`, in `services/user-group/`) and the account gets in without
          // any capability: empty listing and access denied everywhere. `POST
          // /users` already made this link; the public sign-up did not, and
          // migration 40 only adopted the orphans that existed at the switch.
          if (workspace && membershipGroupId) {
            await this.members.enroll({
              workspace: workspace.id,
              user: created.id,
              groups: [membershipGroupId],
            })
          }

          return right(null)
        },
      )
      if (account.isLeft()) {
        await this.undo(createdId)
        return account
      }
      // Committed: what fails from here on (the mail) keeps the account.
      createdId = null

      await this.emailQueue.enqueueAccountEmail({
        template: 'sign-up',
        data: { name: payload.name, email: payload.email },
        to: [payload.email],
        subject: t('mail.signup_subject'),
        locale: payload.locale,
      })

      return right(null)
    } catch (error) {
      await this.undo(createdId)
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      // A race of two equal sign-ups: the unique e-mail index refuses the
      // second, which answers like the `emailTaken` above, and not with a 500.
      if (WriteRefusalError.isDuplicateKey(error)) {
        await this.warnExistingAccount(payload)
        return right(null)
      }
      logger.error({ err: error }, '[authentication/sessions > sign-up][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'AUTHENTICATION_SESSION_SIGN_UP_ERROR',
        ),
      )
    }
  }

  /**
   * Undoes a sign-up that failed after the account's insert. Best effort: a
   * failure here is logged, and the answer stays the one of the original failure.
   */
  private async undo(userId: string | null): Promise<void> {
    if (!userId) return
    try {
      await this.members.deleteOfUsers([userId])
      await this.users.deleteById(userId)
    } catch (error) {
      logger.error(
        { err: error, userId },
        '[authentication/sessions > sign-up][undo] incompleto',
      )
    }
  }

  /** Notice to the e-mail owner: someone tried to create an account with it. */
  private async warnExistingAccount(payload: Payload): Promise<void> {
    // The notice goes to the account owner: in their language, not in that of whoever tried.
    const owner = await this.users.findActiveByEmail(payload.email)
    const locale = owner?.locale ?? payload.locale
    await this.emailQueue.enqueueAccountEmail({
      template: 'sign-up-existing',
      data: { name: payload.name, email: payload.email },
      to: [payload.email],
      subject: this.i18n.translator(locale)('mail.signup_existing_subject'),
      locale,
    })
  }
}
