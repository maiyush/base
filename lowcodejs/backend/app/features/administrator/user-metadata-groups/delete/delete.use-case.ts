import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserMetadataGroupDeletePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { metadataGroupNotFoundException } from '#features/administrator/user-metadata-groups/_shared.user-metadata-group-refusal'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorUserMetadataGroupDeleteUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorUserMetadataGroupDeletePayload>,
      WithActor
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const group = await this.groups.findActiveById(payload._id)
      if (!group) return left(metadataGroupNotFoundException(t))

      // The values already stored in the users stay: removing a group is not
      // erasing personal data, and the read ignores keys with no definition.
      group.sendToTrash(this.date.now())
      await this.groups.save(group)

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > delete][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_METADATA_GROUP_DELETE_ERROR',
        ),
      )
    }
  }
}
