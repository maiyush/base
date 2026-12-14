import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { FieldValidationConfig, RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type {
  ValidationContext,
  ValidationFieldShape,
} from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

// "Grupo existe": each id stored in the field must match an existing
// user group. Sibling of USER_EXISTS, for the field that points to an area instead
// of a person. Only by id; a group has no natural identifier like the e-mail.
@Service()
export default class GroupExistsRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.GROUP_EXISTS
  readonly label = 'Grupo existe'
  readonly requiresConfig = false

  appliesTo(field: ValidationFieldShape): boolean {
    return field.type === FIELD_TYPE.USER_GROUP
  }

  async validate(
    value: RowPayloadValue | undefined,
    _config: FieldValidationConfig,
    context: ValidationContext,
  ): Promise<FieldFailure | null> {
    if (this.isEmpty(value)) return null

    for (const candidate of this.idCandidates(value)) {
      const exists = await context.deps.groupExistsById(candidate)
      if (!exists) return 'row.value_group_not_found'
    }

    return null
  }
}
