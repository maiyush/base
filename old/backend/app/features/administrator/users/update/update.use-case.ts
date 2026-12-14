import { left, right, USER_STATUS } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  ValueOf,
  AdministratorUserUpdatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Locale, Message, MessageKey, Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import type { WithActor } from '#core/validator'
import {
  User,
  type UserNoticeableChange,
  type UserUpdateInput,
} from '#domain/user/user.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  UserPresenter,
  type UserResponse,
} from '#features/_shared.user-response'
import {
  userDeactivateSelfException,
  userGroupNotFoundException,
  userNotFoundException,
  userPrivilegedGroupException,
  userUnheldGrantException,
} from '#features/administrator/users/_shared.user-refusal'
import UserPolicy from '#policies/user.policy'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import UserMetadataValidatorService from '#services/user-metadata-validator/user-metadata-validator.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, UserResponse>
type Payload = Readonly<Merge<AdministratorUserUpdatePayload, WithActor>>
type RecipientType = 'current' | 'old' | 'new'

const STATUS_CHANGE_LABELS: Readonly<
  Record<ValueOf<typeof USER_STATUS>, MessageKey>
> = {
  [USER_STATUS.ACTIVE]: 'mail.account_changed_reactivated',
  [USER_STATUS.INACTIVE]: 'mail.account_changed_deactivated',
}

/** Subject of the account-changed notice, by recipient. */
const ACCOUNT_CHANGED_SUBJECT: Readonly<Record<RecipientType, MessageKey>> = {
  current: 'mail.account_changed_subject_current',
  old: 'mail.account_changed_subject_old',
  new: 'mail.account_changed_subject_new',
}

@Service()
export default class AdministratorUserUpdateUseCase {
  constructor(
    private readonly userPolicy: UserPolicy,
    private readonly emailQueue: MailQueueContract,
    private readonly userGroup: UserGroupAuthorityService,
    private readonly userGroupStructure: UserGroupService,
    private readonly workspace: WorkspaceService,
    private readonly members: WorkspaceMemberRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly users: UserRepository,
    private readonly password: PasswordContract,
    private readonly metadataGroups: UserMetadataGroupRepository,
    private readonly metadata: UserMetadataValidatorService,
    private readonly i18n: I18nService,
  ) {}

  /** The groups requested in the body: the main one and the additional ones. */
  private targetGroupIds(payload: Payload): string[] {
    return [payload.group, ...(payload.groups ?? [])].filter(
      (id): id is string => Boolean(id),
    )
  }

  /**
   * Nothing prevented assigning oneself (or others) the MASTER/ADMINISTRATOR group:
   * whoever had MANAGE_USERS self-promoted in one request, and a privileged one bypasses
   * all the guards. Through the **closure**, in the current plane.
   */
  private async canAssignGroup(payload: Payload): Promise<boolean> {
    const targetIds = this.targetGroupIds(payload)
    if (targetIds.length === 0) return true

    if (!(await this.userGroupStructure.grantsPrivilege(targetIds))) return true

    const actor = await this.users.findActiveView(payload.actor.id)
    return this.userGroup.isMaster(actor)
  }

  /**
   * Before, only existence was assumed: `canAssignGroup` looked up the groups, but
   * a non-existent group became `undefined` and passed straight through, storing a phantom
   * FK. It guards existence before any write.
   */
  private async assertGroupsExist(
    t: Translate,
    payload: Payload,
    workspaceId: string | null,
  ): Promise<HTTPException | null> {
    const targetIds = this.targetGroupIds(payload)
    if (targetIds.length === 0) return null

    const find = async (): Promise<Set<string>> =>
      this.userGroups.activeIdsAmong(targetIds)

    // **The plane of the check follows the destination of the id.**
    //
    // In the installation the id goes to the account (`user.group`), and there only an
    // installation group fits: accepting any plane stored a scoped id -- the same
    // pollution migration 45 repairs -- and also escaped
    // `canAssignGroup`, which queries the current plane and did not recognize as
    // privileged the MASTER copy of an environment.
    //
    // Inside an environment nothing goes to the account, and the form returns its
    // `user.group`, which is always the installation's: scoping there made editing
    // only the name answer 404. What decides what is an authority change is
    // `workspaceGroupIds`, and it filters by the environment.
    let found: Set<string>
    if (workspaceId)
      found = await TenantScope.runUnfilteredAcrossWorkspaces(find)
    else found = await TenantScope.runInInstallationScope(find)

    if (targetIds.some((id) => !found.has(id))) {
      return userGroupNotFoundException(t)
    }

    return null
  }

  /**
   * Of the requested ids, those that belong to the **current environment** — the only ones that
   * mean an authority change. The rest is an echo of the form, which returns the
   * account's installation groups, and is ignored.
   */
  private async workspaceGroupIds(
    payload: Payload,
    workspaceId: string,
  ): Promise<string[]> {
    const targetIds = this.targetGroupIds(payload)
    if (targetIds.length === 0) return []

    const groups = await this.userGroups.listActiveInWorkspace(
      workspaceId,
      targetIds,
    )

    return Array.from(new Set(groups.map((group) => group._id)))
  }

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The same rule as `bulk-update`: nobody deactivates their own account.
      const self = User.refuseSelfDeactivation({
        target: payload._id,
        actor: payload.actor.id,
        status: payload.status,
      })
      if (self.isLeft()) return left(userDeactivateSelfException(t, self.value))

      // Inside an environment only its member is a legitimate target.
      if (!(await this.workspace.isInCurrentPlane(payload._id))) {
        return left(userNotFoundException(t))
      }

      const user = await this.users.findActiveById(payload._id)

      if (!user) return left(userNotFoundException(t))

      // The **target's** privilege was not checked anywhere.
      // `canAssignGroup` only fires when `group`/`groups` comes in the body, so
      // `PATCH /users/<masterId> {"password":"x"}` by whoever has `MANAGE_USERS`
      // reset the MASTER password and handed over the installation. The guard is the same
      // as `send-to-trash`'s, only over the patch target, and it comes before
      // any write.
      const actor = await this.users.findActiveView(payload.actor.id)
      const target = await this.users.findActiveView(user.id)
      const allowed = await this.userPolicy.update(actor, target)

      if (!allowed)
        return left(
          HTTPException.Forbidden(
            t('user.cannot_update_privileged_user'),
            'CANNOT_UPDATE_PRIVILEGED_USER',
          ),
        )

      // Password, e-mail and status belong to the account, which is global: inside an
      // environment, an account that also exists outside it only changes by whoever manages
      // users in the installation. Only what changes counts: the form returns the
      // current e-mail and status.
      const touchesCredentials = user.touchesCredentials(payload)

      if (
        touchesCredentials &&
        !(await this.userPolicy.updateCredentials(actor, target))
      )
        return left(
          HTTPException.Forbidden(
            t('user.account_credentials_installation_only'),
            'ACCOUNT_CREDENTIALS_INSTALLATION_ONLY',
          ),
        )

      const workspaceId = TenantScope.currentWorkspaceId()

      const missingGroup = await this.assertGroupsExist(t, payload, workspaceId)
      if (missingGroup) return left(missingGroup)

      if (!(await this.canAssignGroup(payload))) {
        return left(userPrivilegedGroupException(t))
      }

      // In the installation the groups go to the account: the actor cannot grant a
      // capability it does not hold (inside a workspace the change is refused
      // below and goes through the members route, which has the same ceiling).
      if (
        !workspaceId &&
        (await this.userGroup.grantsBeyondActor({
          actor,
          target,
          groupIds: this.targetGroupIds(payload),
        }))
      ) {
        return left(userUnheldGrantException(t))
      }

      // Inside an environment, changing someone's group is changing the groups of the
      // **membership**: it is what decides authority there. Before, the patch fell on
      // `user.group`/`user.groups`, which are **installation** refs, and the effect
      // was doubly wrong: the screen said it had changed the group while the access
      // in the environment stayed the same, and the scoped id stored on the account brought down
      // its instance closure, silently.
      //
      // **This route is not the authority over the environment groups.** Only the id of
      // the environment itself counts as a change request; the form also returns
      // the account's installation groups, and those are an echo.
      //
      // Storing the change here was a mistake, and an expensive one: the form is seeded from
      // `user.group`/`user.groups` (installation), so inside an environment the
      // selects **render empty** and the payload arrives with a single valid id.
      // A `$set` with that id deleted the other groups of the membership -- groups
      // the operator never saw on the screen. A silent loss of access fired
      // by the most common action of the screen.
      //
      // The backend has no way to tell "I have no additional group" from "the
      // screen did not show me the additional ones", so it refuses instead of guessing. The
      // change has an owner: `PATCH /workspaces/:id/members/:userId/groups`, which
      // receives the **whole** set, validates the plane and keeps the invariant of the
      // last administrator.
      if (workspaceId) {
        const requested = await this.workspaceGroupIds(payload, workspaceId)

        const member = await this.members.findActiveOf(workspaceId, payload._id)

        // Without a membership any requested group is a change of authority.
        let changesAuthority = requested.length > 0
        if (member) changesAuthority = member.changesGroups(requested)

        if (changesAuthority) {
          return left(
            HTTPException.Conflict(
              t('user.workspace_member_groups_readonly'),
              'WORKSPACE_MEMBER_GROUPS_READONLY',
              { group: t('user.field_error_member_groups_elsewhere') },
            ),
          )
        }
      }

      // The create already blocks a duplicate e-mail; the update stored it directly. Without
      // filtering the trash, as in the create: the `email_unique` index is total, and
      // the e-mail of an account in the trash brought down the update with E11000 (500).
      if (payload.email && user.changesEmail(payload.email)) {
        if (await this.users.emailTaken(payload.email, user.id)) {
          return left(
            HTTPException.Conflict(
              t('user.email_already_exists'),
              'USER_ALREADY_EXISTS',
            ),
          )
        }
      }

      // Only the groups the body mentions change; the rest stays as stored.
      if (payload.metadata) {
        const metadata = await this.metadata.validate({
          groups: await this.metadataGroups.listActiveView(),
          payload: payload.metadata,
          current: user.snapshot().metadata,
          mode: 'update',
          locale: payload.actor.locale,
        })
        if (metadata.isLeft())
          return left(
            HTTPException.UnprocessableEntity(
              t('common.invalid_request'),
              'VALIDATION_ERROR',
              metadata.value,
            ),
          )
        user.changeMetadata(metadata.value)
      }

      const oldEmail = user.email

      // A key, and not a sentence: the notice comes out in the account's language (`i18n.md` §3).
      const noticeable = user.noticeableChanges(payload)
      const changes = noticeable.map((change) => this.noticeOf(change))
      const emailChanged = noticeable.some((change) => change.kind === 'EMAIL')

      // `_id` and `actor` are not patch. Inside an environment the account does not
      // receive the scoped id: `user.group`/`user.groups` only reference an installation
      // group. See the invariant note in `services/workspace/`.
      let groups: Pick<UserUpdateInput, 'group' | 'groups'> = {}
      if (!workspaceId)
        groups = { group: payload.group, groups: payload.groups }
      const update: UserUpdateInput = {
        name: payload.name,
        email: payload.email,
        status: payload.status,
        ...groups,
      }

      // Deactivating the account is ending its session, and not suspending it: without the
      // new generation, the token issued before became fully valid again as soon as
      // the account was reactivated — the seven days of the refresh comfortably cover an
      // administrative off-on. A new password also brings down the sessions.
      // A single write, atomic on standalone Mongo (decision #20): the patch and the
      // session generation together (the entity decides when it goes up).
      if (payload.password) {
        user.update({
          ...update,
          password: await this.password.hash(payload.password),
        })
        // Read just above: gone now is a defect (500), not a 404.
        if (!(await this.users.save(user)))
          return left(this.failure(t, 'account gone before the write'))
      } else {
        user.update(update)
        // Removed between the read above and this write: same answer as when
        // the read itself misses it.
        if (!(await this.users.save(user)))
          return left(userNotFoundException(t))
      }

      const updated = await this.users.detail(user.id)
      if (!updated) return left(this.failure(t, 'account gone after the write'))

      // Only a sensitive field (password, e-mail, status) notifies; name and group are
      // silent. With a changed e-mail two go out: a security alert to the
      // old one and a confirmation to the new one.
      if (changes.length > 0) {
        if (emailChanged) {
          await this.enqueueAccountChangedEmail(
            oldEmail,
            updated.name,
            changes,
            'old',
            user.locale,
          )
          await this.enqueueAccountChangedEmail(
            updated.email,
            updated.name,
            changes,
            'new',
            user.locale,
          )
        } else {
          await this.enqueueAccountChangedEmail(
            updated.email,
            updated.name,
            changes,
            'current',
            user.locale,
          )
        }
      }

      const [shown] = await this.metadata.expose([updated])
      if (!shown) return left(this.failure(t, 'account gone after the write'))
      return right(UserPresenter.response(shown))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > update][error]')
      return left(this.failure(t))
    }
  }

  /** The notice line of a change, as a key of the account's language. */
  private noticeOf(change: UserNoticeableChange): Message {
    if (change.kind === 'EMAIL')
      return {
        key: 'mail.account_changed_email',
        params: { email: change.email },
      }
    if (change.kind === 'STATUS') return STATUS_CHANGE_LABELS[change.status]
    return 'mail.account_changed_password'
  }

  private async enqueueAccountChangedEmail(
    to: string,
    name: string,
    changes: ReadonlyArray<Message>,
    recipientType: RecipientType,
    locale: Locale,
  ): Promise<void> {
    const t = this.i18n.translator(locale)
    await this.emailQueue.enqueue({
      template: 'user-account-changed',
      data: { name, changes: changes.map(t), recipientType },
      to: [to],
      subject: t(ACCOUNT_CHANGED_SUBJECT[recipientType]),
      locale,
    })
  }

  /**
   * The answer of a defect: the record read or written just before is gone.
   * The same 500 the `catch` gives, logged under the same tag.
   */
  private failure(t: Translate, cause?: string): HTTPException {
    if (cause) logger.error({ cause }, '[administrator/users > update][error]')
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ADMINISTRATOR_USER_UPDATE_ERROR',
    )
  }
}
