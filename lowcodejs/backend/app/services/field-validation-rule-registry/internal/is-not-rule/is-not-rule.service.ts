import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { FieldValidationConfig, RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type { ValidationFieldShape } from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

// "Diferente de": the value cannot be any of `config.values`.
@Service()
export default class IsNotRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.IS_NOT
  readonly label = 'Diferente de'
  readonly requiresConfig = true

  appliesTo(field: ValidationFieldShape): boolean {
    return (
      field.type === FIELD_TYPE.TEXT_SHORT ||
      field.type === FIELD_TYPE.TEXT_LONG
    )
  }

  // The rule is synchronous; the contract is `Promise` because some rules query
  // the database (`FieldValidationRuleBase`).
  validate(
    value: RowPayloadValue | undefined,
    config: FieldValidationConfig,
  ): Promise<FieldFailure | null> {
    return Promise.resolve(this.failureOf(value, config))
  }

  private failureOf(
    value: RowPayloadValue | undefined,
    config: FieldValidationConfig,
  ): FieldFailure | null {
    if (this.isEmpty(value)) return null

    let disallowed: Array<string | number> = []
    if (Array.isArray(config.values)) disallowed = config.values

    // TEXT_SHORT and TEXT_LONG: the value is text (or a number coming from import).
    if (typeof value !== 'string' && typeof value !== 'number') return null
    const current = String(value)
    if (disallowed.map((item) => String(item)).includes(current))
      return 'row.value_not_allowed'
    return null
  }
}
