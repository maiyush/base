import { left, right, OrderParams } from '@lowcodejs/shared'
import type { Either, OrderParam } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  UserGroupPresenter,
  type UserGroupView,
} from '#features/administrator/user-groups/user-groups.presenter'
import type { AdministratorUserGroupPaginatePayload } from '#features/administrator/user-groups/user-groups.validator'
import type { UserGroupListCriteria } from '#repositories/user-group/user-group.repository'
import {
  USER_GROUP_SORT_PATH,
  UserGroupRepository,
} from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupService from '#services/user-group/user-group.service'

type Response = Either<HTTPException, Paginated<UserGroupView>>
type Payload = AdministratorUserGroupPaginatePayload

/** Total over the validator's `order-*`: a new parameter there breaks here. */
const SORT_PATH = {
  ...USER_GROUP_SORT_PATH,
} as const satisfies Record<OrderParam<Payload>, string>

@Service()
export default class AdministratorUserGroupPaginateUseCase {
  constructor(
    private readonly userGroup: UserGroupService,
    private readonly userGroups: UserGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const sort = OrderParams.toSort(payload, SORT_PATH)

      const criteria: UserGroupListCriteria = {
        search: payload.search,
        trashed: payload.trashed ?? false,
        hideMaster: await this.userGroup.hidesMasterFrom(payload.actor.id),
      }

      let order: Record<string, 'asc' | 'desc'> = { name: 'asc' }
      if (Object.keys(sort).length > 0) order = sort

      // Tie-break by `_id` in the direction of the last key: two groups with the same
      // name came out in the same order in `asc` and in `desc`, and the page oscillated.
      const last = Object.values(order).at(-1)
      if (last) order = { ...order, _id: last }

      const groups = await this.userGroups.pageMatching({
        ...criteria,
        sort: order,
        skip: (payload.page - 1) * payload.perPage,
        limit: payload.perPage,
      })

      const total = await this.userGroups.countMatching(criteria)

      const meta = ResponseEnvelope.buildMeta(total, payload)

      return right(UserGroupPresenter.paginated({ meta, data: groups }))
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-groups > paginate][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_PAGINATE_ERROR',
        ),
      )
    }
  }
}
