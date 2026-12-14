import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  UserGroupPresenter,
  type UserGroupView,
} from '#features/administrator/user-groups/user-groups.presenter'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupService from '#services/user-group/user-group.service'

type Response = Either<HTTPException, UserGroupView[]>
type Payload = WithActor

@Service()
export default class AdministratorUserGroupListUseCase {
  constructor(
    private readonly userGroup: UserGroupService,
    private readonly userGroups: UserGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const groups = await this.userGroups.listMatching({
        trashed: false,
        hideMaster: await this.userGroup.hidesMasterFrom(payload.actor.id),
      })

      return right(UserGroupPresenter.list(groups))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/user-groups > list][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_LIST_ERROR',
        ),
      )
    }
  }
}
