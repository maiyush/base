import { left, right } from '@lowcodejs/shared'
import type {
  AdministratorUserMetadataGroupUpdatePayload,
  Either,
  Merge,
  UserMetadataGroup as UserMetadataGroupRecord,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { metadataGroupNotFoundException } from '#features/administrator/user-metadata-groups/_shared.user-metadata-group-refusal'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, UserMetadataGroupRecord>

@Service()
export default class AdministratorUserMetadataGroupUpdateUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorUserMetadataGroupUpdatePayload>,
      WithActor
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const group = await this.groups.findActiveById(payload._id)
      if (!group) return left(metadataGroupNotFoundException(t))

      // Absent keeps the stored value; `null` clears the description.
      let description = group.snapshot().description
      if (payload.description !== undefined) description = payload.description
      group.rename(payload.name ?? group.name, description)
      if (payload.active !== undefined) group.activate(payload.active)
      await this.groups.save(group)

      const view = await this.groups.detail(group.id)
      if (!view) return left(this.internalError(t))
      return right(view)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > update][error]',
      )
      return left(this.internalError(t))
    }
  }

  private internalError(t: Translate): HTTPException {
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ADMINISTRATOR_USER_METADATA_GROUP_UPDATE_ERROR',
    )
  }
}
