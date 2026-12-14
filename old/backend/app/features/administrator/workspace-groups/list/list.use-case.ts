import { left, right } from '@lowcodejs/shared'
import type { Either, Group, Merge } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { data: Group[] }>

/**
 * Group catalog of **one** environment.
 *
 * It exists because inviting someone to environment X requires choosing among the groups
 * of X, and whoever invites is usually in the installation; `GET /user-group` lists the
 * groups of the current plane, which are others. Without this the invitation form has
 * nothing to offer.
 */
@Service()
export default class AdministratorWorkspaceGroupListUseCase {
  constructor(
    private readonly userGroups: UserGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<{ workspaceId: string }>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const data = await this.userGroups.listActiveInWorkspace(
        payload.workspaceId,
      )

      return right({ data })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/workspace-groups > list][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('workspace.group_list_error'),
          'ADMINISTRATOR_WORKSPACE_GROUP_LIST_ERROR',
        ),
      )
    }
  }
}
