import { left, right, ROLE } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserGroupShowPayload,
} from '@lowcodejs/shared'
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

type Response = Either<HTTPException, UserGroupView>
type Payload = Readonly<Merge<AdministratorUserGroupShowPayload, WithActor>>

@Service()
export default class AdministratorUserGroupShowUseCase {
  constructor(
    private readonly userGroups: UserGroupRepository,
    private readonly userGroup: UserGroupService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // No trash filter: the detail screen needs to open the
      // discarded group to offer restore/delete. Writing stays forbidden;
      // `update` filters `trashed: false`.
      const group = await this.userGroups.detail(payload._id)

      // The listing hides MASTER from whoever is not MASTER; the detail too,
      // with the same 404 as a non-existent group.
      const hidden =
        group?.slug === ROLE.MASTER &&
        (await this.userGroup.hidesMasterFrom(payload.actor.id))

      if (!group || hidden)
        return left(
          HTTPException.NotFound(
            t('user_group.not_found'),
            'USER_GROUP_NOT_FOUND',
          ),
        )

      return right(UserGroupPresenter.show(group))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/user-groups > show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_SHOW_ERROR',
        ),
      )
    }
  }
}
