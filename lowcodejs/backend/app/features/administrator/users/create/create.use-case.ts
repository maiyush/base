import type { Either } from '@lowcodejs/shared'
import { left, right, ROLE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Message, Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { TenantScope } from '#core/tenant-scope'
import { User } from '#domain/user/user.entity'
import { UserGroup } from '#domain/user-group/user-group.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  UserPresenter,
  type UserResponse,
} from '#features/_shared.user-response'
import {
  userGroupException,
  userGroupNotFoundException,
  userPrivilegedGroupException,
  userUnheldGrantException,
} from '#features/administrator/users/_shared.user-refusal'
import type { AdministratorUserCreatePayload } from '#features/administrator/users/users.validator'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import UserMetadataValidatorService from '#services/user-metadata-validator/user-metadata-validator.service'
import { Env } from '#start/env'

type Response = Either<HTTPException, UserResponse>
type Payload = Readonly<AdministratorUserCreatePayload>

@Service()
export default class AdministratorUserCreateUseCase {
  constructor(
    private readonly passwordService: PasswordContract,
    private readonly emailQueue: MailQueueContract,
    private readonly userGroup: UserGroupService,
    private readonly authority: UserGroupAuthorityService,
    private readonly members: WorkspaceMemberRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly users: UserRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly transaction: UnitOfWork,
    private readonly metadataGroups: UserMetadataGroupRepository,
    private readonly metadata: UserMetadataValidatorService,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Creates the account and its membership (in the current environment, or in
   * the default one from the installation plane), then sends the welcome mail.
   *
   * Compensation (decision #69, Mongo without a transaction): writes the
   * account, tries the membership; a `left` or a throw after the account's
   * insert deletes its memberships and the account (`undo`), so the e-mail does
   * not stay stuck on an account that no environment sees.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    // The account inserted, for the undo; set right before the insert.
    let createdId: string | null = null
    try {
      const informed = User.requireGroup(payload.group)
      if (informed.isLeft()) return left(userGroupException(t, informed.value))

      // All the ids, and not only the main one: `groups[]` goes whole to the
      // membership, which **is** the authority inside the environment. Without validating, an
      // id from another plane got in without any check -- the invitation
      // (`workspace/members/invite`) always validated, this path did not.
      // The query is scoped by `ScopedCollection`, so finding it already proves the
      // group belongs to the current plane.
      const targetIds = [payload.group, ...(payload.groups ?? [])]

      const groups = await this.userGroups.findActiveByIds(targetIds)
      const found = new Set(groups.map((group) => group.id))

      if (targetIds.some((id) => !found.has(id)))
        return left(userGroupNotFoundException(t))

      // Mirrors the update guard. Without this whoever has `MANAGE_USERS` creates a
      // MASTER account and promotes themselves through the back door -- and the translation by
      // slug of `installationGroupIdFor` made that reachable also from
      // inside an environment, choosing the local MASTER copy. Through the
      // **closure**, not through the direct slug.
      const actor = await this.users.findActiveView(payload.actor.id)
      if (await this.userGroup.grantsPrivilege(targetIds)) {
        if (!(await this.authority.isMaster(actor)))
          return left(userPrivilegedGroupException(t))
      }

      // Same ceiling as the workspace invite: the new account, which the
      // actor controls (it picks e-mail and password), cannot be born with a
      // capability the actor does not hold.
      if (
        await this.authority.grantsBeyondActor({
          actor,
          target: null,
          groupIds: targetIds,
        })
      )
        return left(userUnheldGrantException(t))

      // Without filtering the trash: the `email_unique` index is total, and an account
      // in the trash with the same e-mail brought down the insert with E11000 (500). The
      // refusal says where the account is, for whoever can restore it.
      const taken = await this.users.emailTaken(payload.email)

      if (taken) {
        let message: Message = 'user.already_exists'
        if (taken === 'trashed') message = 'user.already_exists_in_trash'
        return left(
          HTTPException.Conflict(t(message), 'USER_ALREADY_EXISTS', {
            email: t(message),
          }),
        )
      }

      // The metadata of a new account asks for every required field of the
      // live groups, even when the body carries none.
      const metadata = await this.metadata.validate({
        groups: await this.metadataGroups.listActiveView(),
        payload: payload.metadata ?? {},
        current: {},
        mode: 'create',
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

      const passwordHash = await this.passwordService.hash(payload.password)

      const workspaceId = TenantScope.currentWorkspaceId()

      // Inside an environment the payload carries group ids **of that** environment
      // (the picker is fed by `GET /user-group`, scoped). They cannot
      // go to `user.group`/`user.groups`, which are installation refs and the
      // only source of instance authority: a scoped id there makes the
      // `isMaster`/`isPrivileged` closure come back empty, silently. The main group is
      // translated to the installation equivalent, and the additional ones go whole
      // to the membership, which is where the authority in the environment really lives.
      let accountGroupId = payload.group
      let accountGroupIds = payload.groups ?? []
      if (workspaceId) {
        accountGroupId = await this.userGroup.installationGroupIdFor(
          payload.group,
        )
        accountGroupIds = []
      }

      // `actor` is whoever created it, not an account field.
      const born = User.create({
        id: this.users.nextId(),
        name: payload.name,
        email: payload.email,
        password: passwordHash,
        group: accountGroupId,
        groups: accountGroupIds,
        metadata: metadata.value,
      })
      if (born.isLeft()) return left(userGroupException(t, born.value))

      // The membership that fails undoes the account: Postgres by the unit of
      // work, Mongo by `undo`.
      const account = await this.transaction.run<HTTPException, User>(
        async () => {
          const created = born.value
          createdId = created.id
          await this.users.create(created)

          // An account created from inside an environment enters as its member, with
          // the chosen groups. Without this it would be born invisible: what decides
          // who shows up in the listing and who has authority inside the environment
          // is the membership. The additional ones only started to count here: before they went
          // to `user.groups` with a scoped id, where no closure
          // saw them.
          if (workspaceId) {
            await this.members.enroll({
              workspace: workspaceId,
              user: created.id,
              groups: Array.from(
                new Set([payload.group, ...(payload.groups ?? [])]),
              ),
            })
          }

          // Created in the installation plane (without `X-Workspace`), the account enters
          // the default environment, as in public sign-up. Without this it did not
          // show up in the lookup nor in the listing of any environment until someone
          // invited it.
          if (!workspaceId) {
            await this.joinDefaultWorkspace(
              created.id,
              groups.find((group) => group.id === payload.group)?.slug,
            )
          }

          return right(created)
        },
      )
      if (account.isLeft()) {
        await this.undo(createdId)
        return left(account.value)
      }
      // Committed: what fails from here on (the mail) keeps the account.
      createdId = null

      // Inserted above: missing now is a defect (500).
      const created = await this.users.detail(account.value.id)
      if (!created)
        return left(this.failure(t, 'account gone after the insert'))

      await this.emailQueue.enqueue({
        template: 'user-created',
        data: {
          name: payload.name,
          email: payload.email,
          loginUrl: Env.APP_CLIENT_URL,
        },
        to: [payload.email],
        subject: this.i18n.translator(account.value.locale)(
          'mail.user_created_subject',
        ),
        locale: account.value.locale,
      })

      const [shown] = await this.metadata.expose([created])
      if (!shown) return left(this.failure(t, 'account gone after the insert'))
      return right(UserPresenter.response(shown))
    } catch (error) {
      await this.undo(createdId)
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > create][error]')
      return left(this.failure(t))
    }
  }

  /**
   * Undoes a create that failed after the account's insert. Best effort: a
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
        '[administrator/users > create][undo] incompleto',
      )
    }
  }

  /**
   * Membership in the default environment with the system group of the same slug as the
   * group chosen in the installation; an installation custom group has no counterpart in the
   * environment and becomes REGISTERED. The additional `groups[]` belong to the installation and
   * stay only on the account.
   *
   * It reads the group before falling back to `systemGroup`: that goes through
   * `ensureSystemGroups`, which rewrites the four groups on each call.
   */
  private async joinDefaultWorkspace(
    userId: string,
    installationSlug: string | undefined,
  ): Promise<void> {
    const workspace = await this.workspaces.findActiveDefault()
    if (!workspace) return

    const workspaceId = workspace.id

    let slug: string = ROLE.REGISTERED
    if (installationSlug && UserGroup.isSystemSlug(installationSlug))
      slug = installationSlug.toUpperCase()

    let groupId = await this.userGroups.findActiveIdInWorkspace(
      workspaceId,
      slug,
    )
    if (!groupId) {
      const system = await this.userGroup.systemGroup(workspaceId, slug)
      groupId = system._id
    }

    await this.members.enroll({
      workspace: workspaceId,
      user: userId,
      groups: [groupId],
    })
  }

  /**
   * The answer of a defect: the record read or written just before is gone.
   * The same 500 the `catch` gives, logged under the same tag.
   */
  private failure(t: Translate, cause?: string): HTTPException {
    if (cause) logger.error({ cause }, '[administrator/users > create][error]')
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ADMINISTRATOR_USER_CREATE_ERROR',
    )
  }
}
