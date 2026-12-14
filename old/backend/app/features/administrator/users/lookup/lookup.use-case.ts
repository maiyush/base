import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserLookupPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { ResponseEnvelope } from '#core/response'
import type { PaginationMeta } from '#core/response'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { UserLookupItem } from '#features/_shared.user-lookup'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

export type UserLookupPage = {
  data: Array<UserLookupItem>
  meta: PaginationMeta
}

type Response = Either<HTTPException, UserLookupPage>

/**
 * The users the user picker may offer: forum (participants and
 * mention), USER field of the record. The full listing (`/users/paginated`) requires
 * `MANAGE_USERS` -- it returns the e-mail, group and status of every account of the plane
 * --, and the registered one got 403 just for opening the forum composer
 * (VIEW-FORUM-01a).
 *
 * Here the surface is another:
 * - only the **members of the current environment**. Without an environment (installation plane)
 *   the answer is empty: the installation plane is the instance administration,
 *   and that is where the leak the listing guard closed would be;
 * - only `ACTIVE` accounts, outside the trash;
 * - only `_id` and `name`, and the search is by name only (searching by e-mail would let one
 *   probe which e-mails have an account, even without returning them).
 */
@Service()
export default class AdministratorUserLookupUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<AdministratorUserLookupPayload>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const memberIds = await this.workspace.currentPlaneMemberIds()
      if (!memberIds || memberIds.length === 0)
        return right({ data: [], meta: ResponseEnvelope.buildMeta(0, payload) })

      const criteria = { memberIds, search: payload.search }
      const users = await this.users.pageLookup({
        ...criteria,
        skip: (payload.page - 1) * payload.perPage,
        limit: payload.perPage,
      })
      const total = await this.users.countLookup(criteria)

      return right({
        data: users.map((user) => ({ _id: user._id, name: user.name })),
        meta: ResponseEnvelope.buildMeta(total, payload),
      })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > lookup][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_LOOKUP_ERROR',
        ),
      )
    }
  }
}
