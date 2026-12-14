import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  WorkspacePresenter,
  type WorkspaceListItem,
} from '#features/administrator/workspaces/workspaces.presenter'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type Payload = Readonly<Merge<WithActor, { trashed?: boolean }>>

type Response = Either<HTTPException, { data: WorkspaceListItem[] }>

@Service()
export default class AdministratorWorkspaceListUseCase {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly users: UserRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Workspaces the user can open. It is the switcher's source, so it returns
   * what they **are a member of**, not the whole installation.
   *
   * MASTER is the installation super admin and sees all of them, including those without
   * a link; without that they would have no way into an environment to
   * administer it.
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const user = await this.users.findActiveView(payload.actor.id)

      if (!user) {
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )
      }

      if (await this.userGroup.isMaster(user)) {
        // The trash is MASTER's only: they are the one who archives and restores, and a
        // member has nothing to do with an archived environment.
        const all = await this.workspaces.listByName(payload.trashed === true)

        return right({
          data: all.map((item) => WorkspacePresenter.listItem(item)),
        })
      }

      const workspaceIds = await this.members.activeWorkspaceIdsOf(
        payload.actor.id,
      )

      const own = await this.workspaces.listActiveByName(workspaceIds)

      return right({
        data: own.map((item) => WorkspacePresenter.listItem(item)),
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/workspaces > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('workspace.list_error'),
          'ADMINISTRATOR_WORKSPACE_LIST_ERROR',
        ),
      )
    }
  }
}
