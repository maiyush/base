import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import type { UserLookupItem } from '#features/_shared.user-lookup'
import { UserRepository } from '#repositories/user/user.repository'
import I18nService from '#services/i18n/i18n.service'
import WorkspaceService from '#services/workspace/workspace.service'

type Response = Either<HTTPException, UserLookupItem>

/**
 * The name of an already chosen user (picker chip, author, mentioned), by the
 * same cut as `lookup`: a member of the current environment. Outside of it, 404 --
 * the same answer as an id that does not exist, so as not to confirm someone else's account.
 * Here an inactive account or one in the trash also counts: the old record still shows
 * who wrote it.
 */
@Service()
export default class AdministratorUserLookupShowUseCase {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly users: UserRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<Readonly<AdministratorUserShowPayload>, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const memberIds = await this.workspace.currentPlaneMemberIds()
      if (!memberIds || !memberIds.includes(payload._id))
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )

      const user = await this.users.detail(payload._id)
      if (!user)
        return left(
          HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND'),
        )

      return right({ _id: user._id, name: user.name })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/users > lookup-show][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_LOOKUP_SHOW_ERROR',
        ),
      )
    }
  }
}
