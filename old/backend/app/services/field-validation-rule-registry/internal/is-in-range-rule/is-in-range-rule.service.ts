import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type {
  FieldValidationConfig,
  FieldValidationConfigValue,
  RowPayloadValue,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type { ValidationFieldShape } from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

// "Maior ou menor que": a numeric value within [min, max]. Both optional
// in config; at least one must be set for the rule to have effect.
@Service()
export default class IsInRangeRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.IS_IN_RANGE
  readonly label = 'Maior ou menor que'
  readonly requiresConfig = true

  appliesTo(field: ValidationFieldShape): boolean {
    return field.type === FIELD_TYPE.TEXT_SHORT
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

    const num = this.toNumber(value)
    if (num === null) return 'row.value_number'

    const min = this.toNumber(config.min)
    const max = this.toNumber(config.max)

    if (min !== null && num < min)
      return { key: 'row.value_min', params: { min: String(min) } }
    if (max !== null && num > max)
      return { key: 'row.value_max', params: { max: String(max) } }
    return null
  }

  /** `number` or numeric text become `number`; the rest, `null`. */
  private toNumber(
    input: RowPayloadValue | FieldValidationConfigValue | undefined,
  ): number | null {
    if (typeof input === 'number' && !Number.isNaN(input)) return input
    if (typeof input === 'string' && input.trim() !== '') {
      const parsed = Number(input)
      if (!Number.isNaN(parsed)) return parsed
    }
    return null
  }
}
