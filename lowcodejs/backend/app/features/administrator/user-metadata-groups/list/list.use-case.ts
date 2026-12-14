import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  UserMetadataGroup as UserMetadataGroupRecord,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, UserMetadataGroupRecord[]>

@Service()
export default class AdministratorUserMetadataGroupListUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(payload: WithActor): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      return right(await this.groups.listActiveView())
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > list][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_METADATA_GROUP_LIST_ERROR',
        ),
      )
    }
  }
}
