import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  WorkspaceMember,
  Merge,
  AdministratorWorkspaceMemberInvitePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  memberGroupMismatchException,
  memberInviteException,
  memberUnheldGrantException,
} from '#features/administrator/workspace-members/_shared.member-refusal'
import { WorkspaceMemberPresenter } from '#features/administrator/workspace-members/workspace-members.presenter'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Payload = Readonly<
  Merge<
    Merge<AdministratorWorkspaceMemberInvitePayload, { workspaceId: string }>,
    WithActor
  >
>

type Response = Either<HTTPException, WorkspaceMember>

@Service()
export default class AdministratorWorkspaceMemberInviteUseCase {
  constructor(
    private readonly userGroups: UserGroupRepository,
    private readonly users: UserRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly workspace: WorkspaceService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The account belongs to the installation, not to the environment: inviting is binding an
      // existing user, not creating a new one.
      const user = await this.users.findActiveView(payload.user)

      if (!user) {
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )
      }

      // The groups must be **of this** workspace; without this one could
      // grant a group of another customer and break the isolation.
      const groups = await this.userGroups.listActiveInWorkspace(
        payload.workspaceId,
        payload.groups,
      )

      if (groups.length !== payload.groups.length)
        return left(memberGroupMismatchException(t))

      // The actor's ceiling: one does not grant a capability one does not have. Without this
      // whoever only had `MANAGE_WORKSPACE` put themselves, or an accomplice, in the
      // group with all the capabilities of the environment.
      if (
        await this.workspace.grantsBeyondActor({
          workspaceId: payload.workspaceId,
          actorId: payload.actor.id,
          targetUserId: payload.user,
          groupIds: payload.groups,
        })
      )
        return left(memberUnheldGrantException(t))

      const existing = await this.members.findOf(
        payload.workspaceId,
        payload.user,
      )

      // A link in the trash is reused instead of creating a second one
      // (`WorkspaceMember.reinvite`).
      if (existing) {
        const reinvited = existing.reinvite({
          groups: payload.groups,
          invitedBy: payload.actor.id,
        })
        if (reinvited.isLeft())
          return left(memberInviteException(t, reinvited.value))

        const restored = await this.members.save(reinvited.value)
        // Gone between the read and this write: nothing left to reuse, so the
        // invite falls through to a fresh membership below.
        if (restored) {
          const view = await this.members.detail(restored.id)
          if (view) return right(WorkspaceMemberPresenter.show(view))
        }
      }

      const created = await this.members.enroll({
        workspace: payload.workspaceId,
        user: payload.user,
        groups: payload.groups,
        invitedBy: payload.actor.id,
      })

      const view = await this.members.detail(created.id)
      // Inserted but gone before the read: the same 500 as the `catch`.
      if (!view)
        return this.failed(t, new Error('Membership sumiu apos o insert'))
      return right(WorkspaceMemberPresenter.show(view))
    } catch (error) {
      return this.failed(t, error)
    }
  }

  /** The `catch` of the action: the known refusal as it came, the rest as 500. */
  private failed(t: Translate, error: unknown): Response {
    const known = ErrorTranslation.systemException(t, error)
    if (known) return left(known)
    // Two simultaneous invites of one account: the unique index
    // `{ workspace, user }` refused the second insert, which is the same 409 as
    // the link found on the read.
    if (WriteRefusalError.isDuplicateKey(error))
      return left(memberInviteException(t, { code: 'WORKSPACE_MEMBER_EXISTS' }))
    logger.error(
      { err: error },
      '[administrator/workspace-members > invite][error]',
    )
    return left(
      HTTPException.InternalServerError(
        t('workspace.member_invite_error'),
        'ADMINISTRATOR_WORKSPACE_MEMBER_INVITE_ERROR',
      ),
    )
  }
}
