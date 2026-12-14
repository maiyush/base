import { left, right, OrderParams } from '@lowcodejs/shared'
import type {
  Either,
  OrderParam,
  Merge,
  AdministratorUserPaginatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { Paginated } from '#core/response'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  UserPresenter,
  type UserResponse,
} from '#features/_shared.user-response'
import {
  USER_SORT_PATH,
  UserRepository,
} from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import UserMetadataValidatorService from '#services/user-metadata-validator/user-metadata-validator.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, Paginated<UserResponse>>
type Payload = Merge<Readonly<AdministratorUserPaginatePayload>, WithLocale>

/** Total over the validator's `order-*`: a new parameter there breaks here. */
const SORT_PATH = {
  ...USER_SORT_PATH,
} as const satisfies Record<OrderParam<Payload>, string>

@Service()
export default class AdministratorUserPaginateUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly metadata: UserMetadataValidatorService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // Inside an environment the listing is of its members. `null` = the installation
      // plane, where the whole installation is the right answer: it is the instance
      // administration plane, and that is where the accounts live.
      //
      // That `null` was the leak, but not because the cut is wrong — it was
      // because the route had no capability guard at all. Whoever arrives here
      // now has `MANAGE_USERS` in the **installation** closure, which is the authority
      // of whoever administers the instance. The cut stays the plane's.
      const criteria = {
        trashed: payload.trashed === true,
        status: payload.status,
        search: payload.search,
        memberIds: await this.workspace.currentPlaneMemberIds(),
      }

      const sort = OrderParams.toSort(payload, SORT_PATH)

      const users = await this.users.pageMatching({
        ...criteria,
        sort,
        skip: (payload.page - 1) * payload.perPage,
        limit: payload.perPage,
      })

      const total = await this.users.countMatching(criteria)

      const meta = ResponseEnvelope.buildMeta(total, payload)

      return right(
        UserPresenter.paginated({
          meta,
          data: await this.metadata.expose(users),
        }),
      )
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > paginate][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_PAGINATE_ERROR',
        ),
      )
    }
  }
}
