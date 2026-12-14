import { left, right } from '@lowcodejs/shared'
import type { Either, WorkspaceMember, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { WorkspaceMemberPresenter } from '#features/administrator/workspace-members/workspace-members.presenter'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { data: WorkspaceMember[] }>

@Service()
export default class AdministratorWorkspaceMemberListUseCase {
  constructor(
    private readonly members: WorkspaceMemberRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<{ workspaceId: string }>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // A link whose account is gone or in the trash is not a member: the
      // listing leaves it out (`listActiveView`).
      const data = await this.members.listActiveView(payload.workspaceId)

      return right(WorkspaceMemberPresenter.list(data))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/workspace-members > list][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('workspace.member_list_error'),
          'ADMINISTRATOR_WORKSPACE_MEMBER_LIST_ERROR',
        ),
      )
    }
  }
}
