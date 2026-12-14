import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserGroupBulkArchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { removableGroupIds } from '#features/administrator/_shared.user-group-removal'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import UserGroupService from '#services/user-group/user-group.service'

type Response = Either<HTTPException, { modified: number }>

@Service()
export default class AdministratorUserGroupBulkArchiveUseCase {
  constructor(
    private readonly userGroups: UserGroupRepository,
    private readonly userGroup: UserGroupService,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<AdministratorUserGroupBulkArchivePayload, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // A system group does not go to the trash, and a group with a member does not
      // either: both stay out without an error.
      const eligible = await removableGroupIds(
        await this.userGroups.findActiveByIds(payload.ids),
        async (groupId) => this.userGroup.hasMembers(groupId),
      )

      const modified = await this.userGroups.trash(eligible, this.date.now())

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-groups > bulk-archive][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_BULK_ARCHIVE_ERROR',
        ),
      )
    }
  }
}
