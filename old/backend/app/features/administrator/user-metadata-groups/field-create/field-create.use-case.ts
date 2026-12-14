import { left, right } from '@lowcodejs/shared'
import type {
  AdministratorUserMetadataFieldCreatePayload,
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
import { fieldValidationInapplicableException } from '#features/_shared.field-validation-refusal'
import {
  metadataFieldAddException,
  metadataGroupNotFoundException,
} from '#features/administrator/user-metadata-groups/_shared.user-metadata-group-refusal'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import I18nService from '#services/i18n/i18n.service'
import SlugService from '#services/slug/slug.service'

type Response = Either<HTTPException, UserMetadataGroupRecord>

@Service()
export default class AdministratorUserMetadataGroupFieldCreateUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly slug: SlugService,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorUserMetadataFieldCreatePayload>,
      WithActor
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const group = await this.groups.findActiveById(payload._id)
      if (!group) return left(metadataGroupNotFoundException(t))

      // A rule that does not fit the type (IS_CPF on a DATE) would sit dead:
      // the write ignores it. Whoever defines the field gets the refusal.
      const inapplicable = this.ruleRegistry.firstInapplicable(
        {
          type: payload.type,
          format: payload.format ?? null,
          multiple: payload.multiple ?? false,
        },
        payload.validations,
      )
      if (inapplicable)
        return left(fieldValidationInapplicableException(t, inapplicable))

      const resolved = this.slug.resolve({ name: payload.name })
      if (resolved.error)
        return left(
          HTTPException.BadRequest(resolved.error, 'INVALID_PARAMETERS', {
            name: resolved.error,
          }),
        )

      const added = group.addField({
        // Key of the value in `users.metadata.<group>.<field>`: no hyphen, so
        // the path reads as a plain property.
        slug: this.slug.toKey(resolved.slug),
        name: payload.name,
        type: payload.type,
        required: payload.required,
        multiple: payload.multiple,
        format: payload.format,
        validations: payload.validations,
        dropdown: payload.dropdown,
        category: payload.category,
        widthInForm: payload.widthInForm,
        permissions: payload.permissions,
      })
      if (added.isLeft()) return left(metadataFieldAddException(t, added.value))

      await this.groups.save(group)

      const view = await this.groups.detail(group.id)
      if (!view) return left(this.internalError(t))
      return right(view)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > field-create][error]',
      )
      return left(this.internalError(t))
    }
  }

  private internalError(t: Translate): HTTPException {
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_CREATE_ERROR',
    )
  }
}
