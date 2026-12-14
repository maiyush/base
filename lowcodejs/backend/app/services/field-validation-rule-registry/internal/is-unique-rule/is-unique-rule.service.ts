import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { FieldValidationConfig, RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type {
  ValidationContext,
  ValidationFieldShape,
} from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

// "Valor único": the typed value cannot exist in any other row of the
// column of the table itself. On update, ignores the row itself (`currentRowId`).
@Service()
export default class IsUniqueRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.IS_UNIQUE
  readonly label = 'Valor único'
  readonly requiresConfig = false

  appliesTo(field: ValidationFieldShape): boolean {
    return field.type === FIELD_TYPE.TEXT_SHORT && !field.multiple
  }

  async validate(
    value: RowPayloadValue | undefined,
    _config: FieldValidationConfig,
    context: ValidationContext,
  ): Promise<FieldFailure | null> {
    if (this.isEmpty(value)) return null
    // `appliesTo` already restricts to single TEXT_SHORT, so here the value is text.
    if (typeof value !== 'string') return null

    const count = await context.deps.countFieldValue(
      context.field.slug,
      value,
      context.currentRowId,
    )
    if (count > 0) return 'row.value_taken'
    return null
  }
}
