import { left, right } from '@lowcodejs/shared'
import type {
  AdministratorUserMetadataFieldUpdatePayload,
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
  metadataFieldEditException,
  metadataGroupNotFoundException,
} from '#features/administrator/user-metadata-groups/_shared.user-metadata-group-refusal'
import { UserMetadataGroupRepository } from '#repositories/user-metadata-group/user-metadata-group.repository'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import I18nService from '#services/i18n/i18n.service'

type Response = Either<HTTPException, UserMetadataGroupRecord>

@Service()
export default class AdministratorUserMetadataGroupFieldUpdateUseCase {
  constructor(
    private readonly groups: UserMetadataGroupRepository,
    private readonly ruleRegistry: FieldValidationRuleRegistryService,
    private readonly i18n: I18nService,
  ) {}

  async execute(
    payload: Merge<
      Readonly<AdministratorUserMetadataFieldUpdatePayload>,
      WithActor
    >,
  ): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    try {
      const group = await this.groups.findActiveById(payload._id)
      if (!group) return left(metadataGroupNotFoundException(t))

      const current = group.fields.find((field) => field.slug === payload.slug)
      if (current && payload.validations) {
        const inapplicable = this.ruleRegistry.firstInapplicable(
          {
            type: current.type,
            format: payload.format ?? current.format,
            multiple: payload.multiple ?? current.multiple,
          },
          payload.validations,
        )
        if (inapplicable)
          return left(fieldValidationInapplicableException(t, inapplicable))
      }

      const edited = group.updateField(payload.slug, {
        name: payload.name,
        required: payload.required,
        multiple: payload.multiple,
        format: payload.format,
        validations: payload.validations,
        dropdown: payload.dropdown,
        category: payload.category,
        widthInForm: payload.widthInForm,
        permissions: payload.permissions,
        position: payload.position,
      })
      if (edited.isLeft())
        return left(metadataFieldEditException(t, edited.value))

      await this.groups.save(group)

      const view = await this.groups.detail(group.id)
      if (!view) return left(this.internalError(t))
      return right(view)
    } catch (error) {
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      logger.error(
        { err: error },
        '[administrator/user-metadata-groups > field-update][error]',
      )
      return left(this.internalError(t))
    }
  }

  private internalError(t: Translate): HTTPException {
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ADMINISTRATOR_USER_METADATA_GROUP_FIELD_UPDATE_ERROR',
    )
  }
}
