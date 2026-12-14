import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { FieldValidationConfig, RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type {
  ValidationContext,
  ValidationFieldShape,
} from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

// "E-mail existe": the typed e-mail must belong to a registered user.
@Service()
export default class EmailExistsRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.EMAIL_EXISTS
  readonly label = 'E-mail existe'
  readonly requiresConfig = false

  appliesTo(field: ValidationFieldShape): boolean {
    return field.type === FIELD_TYPE.TEXT_SHORT
  }

  async validate(
    value: RowPayloadValue | undefined,
    _config: FieldValidationConfig,
    context: ValidationContext,
  ): Promise<FieldFailure | null> {
    if (this.isEmpty(value)) return null
    if (typeof value !== 'string') return null

    const exists = await context.deps.userExistsByEmail(value)
    if (!exists) return 'row.value_user_email_not_found'
    return null
  }
}
