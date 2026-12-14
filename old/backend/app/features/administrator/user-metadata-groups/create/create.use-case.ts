import { left, right } from '@lowcodejs/shared'
import type {
  AdministratorUserMetadataGroupCreatePayload,
  Either,
  Merge,
  UserMetadataGroup as UserMetadataGroupRecord,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import { UserMetadataGroup } from '#domain/user-metadata-group/user-metadata-group.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import { metadataGroupSlugTakenException } from '#features/administrator/user-metadata-groups/_shared.user-metadata-group-refusal'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'

type Response = Either<HTTPException, UserMetadataGroupRecord>

@Service()
export default class AdministratorUserMetadataGroupCreateUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly slug: SlugService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorUserMetadataGroupCreatePayload>,
      WithActor
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      // The slug is the key of the values in `users.metadata`: it is born here
      // from the name and never changes (`UserMetadataGroup.rename`).
      const resolved = this.slug.resolve({ name: payload.name })
      if (resolved.error)
        return left(
          HTTPException.BadRequest(resolved.error, 'INVALID_PARAMETERS', {
            name: resolved.error,
          }),
        )
      if (await this.groups.slugTaken(resolved.slug))
        return left(metadataGroupSlugTakenException(t))

      const siblings = await this.groups.listActive()
      const group = UserMetadataGroup.create({
        id: this.groups.nextId(),
        name: payload.name,
        slug: resolved.slug,
        order: siblings.length,
        description: payload.description,
        active: payload.active,
      })
      await this.groups.create(group)

      const view = await this.groups.detail(group.id)
      if (!view) return left(this.internalError(t))
      return right(view)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      // Two simultaneous creates of one slug: the unique index refused the second.
      if (WriteRefusalError.isDuplicateKey(error))
        return left(metadataGroupSlugTakenException(t))
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > create][error]',
      )
      return left(this.internalError(t))
    }
  }

  private internalError(t: Translate): HTTPException {
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ADMINISTRATOR_USER_METADATA_GROUP_CREATE_ERROR',
    )
  }
}
