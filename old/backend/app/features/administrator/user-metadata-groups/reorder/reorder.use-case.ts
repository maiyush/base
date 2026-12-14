import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Merge,
  AdministratorUserMetadataGroupReorderPayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import type { UserMetadataGroup } from '#domain/user-metadata-group/user-metadata-group.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { metadataGroupNotFoundException } from '#features/administrator/user-metadata-groups/_shared.user-metadata-group-refusal'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, null>

@Service()
export default class AdministratorUserMetadataGroupReorderUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorUserMetadataGroupReorderPayload>,
      WithActor
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // Every item is read before the first write: a missing id leaves the
      // order as it was.
      const placements: Array<{
        readonly group: UserMetadataGroup
        readonly order: number
      }> = []
      for (const item of payload.items) {
        const group = await this.groups.findActiveById(item._id)
        if (!group) return left(metadataGroupNotFoundException(t))
        placements.push({ group, order: item.order })
      }

      for (const placement of placements) {
        placement.group.placeAt(placement.order)
        await this.groups.save(placement.group)
      }

      return right(null)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > reorder][error]',
      )
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_USER_METADATA_GROUP_REORDER_ERROR',
        ),
      )
    }
  }
}
