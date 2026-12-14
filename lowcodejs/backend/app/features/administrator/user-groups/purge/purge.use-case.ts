import type { Either } from '@lowcodejs/shared'
import { left, right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { removableGroupIds } from '#features/administrator/_shared.user-group-removal'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'
import UserGroupService from '#services/user-group/user-group.service'

type Response = Either<HTTPException, { deleted: number }>

@Service()
export default class AdministratorUserGroupPurgeUseCase {
  constructor(
    private readonly userGroups: UserGroupRepository,
    private readonly userGroup: UserGroupService,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithLocale): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      const trashed = await this.userGroups.listTrashed()

      const eligible = await removableGroupIds(trashed, async (groupId) =>
        this.userGroup.hasMembers(groupId),
      )

      const deleted = await this.userGroups.delete(eligible)

      if (deleted > 0)
        await this.userGroups.dropDanglingEncompasses(
          trashed.map((group) => group.id),
        )

      return right({ deleted })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error({ err: error }, '[administrator/user-groups > purge][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_PURGE_ERROR',
        ),
      )
    }
  }
}
