import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  UserMetadataGroup as UserMetadataGroupRecord,
  AdministratorUserMetadataGroupShowPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { metadataGroupNotFoundException } from '#features/administrator/user-metadata-groups/_shared.user-metadata-group-refusal'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, UserMetadataGroupRecord>

@Service()
export default class AdministratorUserMetadataGroupShowUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorUserMetadataGroupShowPayload>,
      WithActor
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const group = await this.groups.detail(payload._id)
      if (!group) return left(metadataGroupNotFoundException(t))

      return right(group)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > show][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_METADATA_GROUP_SHOW_ERROR',
        ),
      )
    }
  }
}
