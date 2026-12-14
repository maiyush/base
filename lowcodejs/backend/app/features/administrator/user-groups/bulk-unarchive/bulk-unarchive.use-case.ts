import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserGroupBulkUnarchivePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, { modified: number }>

@Service()
export default class AdministratorUserGroupBulkUnarchiveUseCase {
  constructor(
    private readonly userGroups: UserGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<AdministratorUserGroupBulkUnarchivePayload, WithLocale>,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    try {
      // `create` already refuses a duplicate slug counting the trash, precisely
      // because restoring a group from there would create two with the same slug -- and the
      // capability closure resolves by slug. Whoever bumps into it stays out.
      const eligible: string[] = []
      for (const group of await this.userGroups.findTrashedByIds(payload.ids)) {
        const free = group.ensureSlugFree({
          slugTaken: await this.userGroups.activeSlugTaken(group.slug),
        })
        if (free.isRight()) eligible.push(group.id)
      }

      const modified = await this.userGroups.restore(eligible)

      return right({ modified })
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-groups > bulk-unarchive][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_GROUP_BULK_UNARCHIVE_ERROR',
        ),
      )
    }
  }
}
