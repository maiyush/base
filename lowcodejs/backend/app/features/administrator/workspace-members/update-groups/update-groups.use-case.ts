import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  WorkspaceMember,
  Merge,
  AdministratorWorkspaceMemberUpdateGroupsPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  memberGroupMismatchException,
  memberNotFoundException,
  memberUnheldGrantException,
} from '#features/administrator/workspace-members/_shared.member-refusal'
import { WorkspaceMemberPresenter } from '#features/administrator/workspace-members/workspace-members.presenter'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Payload = Readonly<
  Merge<
    Merge<
      AdministratorWorkspaceMemberUpdateGroupsPayload,
      { workspaceId: string; targetUserId: string }
    >,
    WithActor
  >
>

type Response = Either<HTTPException, WorkspaceMember>

@Service()
export default class AdministratorWorkspaceMemberUpdateGroupsUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly userGroups: UserGroupRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const member = await this.members.findActiveOf(
        payload.workspaceId,
        payload.targetUserId,
      )

      if (!member) return left(memberNotFoundException(t))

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
          targetUserId: payload.targetUserId,
          groupIds: payload.groups,
        })
      )
        return left(memberUnheldGrantException(t))

      // Demoting the last administrator orphans the environment the same way as
      // removing them; the guard holds for both operations.
      const orphan = await this.workspace.wouldOrphanWorkspace({
        workspaceId: payload.workspaceId,
        userId: payload.targetUserId,
        nextGroupIds: payload.groups,
      })

      if (orphan) {
        return left(
          HTTPException.Conflict(
            t('workspace.last_admin_demote'),
            'WORKSPACE_LAST_ADMIN',
          ),
        )
      }

      member.regroup(payload.groups)
      const updated = await this.members.save(member)
      // Membership removed between the read and the write: the same 500 as the
      // `catch`, now without throwing.
      let view: WorkspaceMember | null = null
      if (updated) view = await this.members.detail(updated.id)
      if (!view) {
        logger.error(
          { err: 'Membership sumiu durante a troca de grupos' },
          '[members > update-groups][error]',
        )
        return left(
          HTTPException.InternalServerError(
            t('workspace.member_update_error'),
            'ADMINISTRATOR_WORKSPACE_MEMBER_UPDATE_GROUPS_ERROR',
          ),
        )
      }

      return right(WorkspaceMemberPresenter.show(view))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/workspace-members > update-groups][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('workspace.member_update_error'),
          'ADMINISTRATOR_WORKSPACE_MEMBER_UPDATE_GROUPS_ERROR',
        ),
      )
    }
  }
}
