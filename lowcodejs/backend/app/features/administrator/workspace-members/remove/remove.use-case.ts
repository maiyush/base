import { left, right } from '@lowcodejs/shared'
import type { Either, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { memberNotFoundException } from '#features/administrator/workspace-members/_shared.member-refusal'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorWorkspaceMemberRemoveUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly members: WorkspaceMemberRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<{ workspaceId: string; userId: string }>,
      WithLocale
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const member = await this.members.findActiveOf(
        payload.workspaceId,
        payload.userId,
      )

      if (!member) {
        return left(memberNotFoundException(t))
      }

      const orphan = await this.workspace.wouldOrphanWorkspace({
        workspaceId: payload.workspaceId,
        userId: payload.userId,
      })

      if (orphan) {
        return left(
          HTTPException.Conflict(
            t('workspace.last_admin_remove'),
            'WORKSPACE_LAST_ADMIN',
          ),
        )
      }

      member.remove(this.date.now())
      const removed = await this.members.save(member)
      // Removed between the read above and this write: same answer as when
      // the read itself misses it.
      if (!removed) return left(memberNotFoundException(t))

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/workspace-members > remove][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('workspace.member_remove_error'),
          'ADMINISTRATOR_WORKSPACE_MEMBER_REMOVE_ERROR',
        ),
      )
    }
  }
}
