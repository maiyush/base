import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type { ValidationFieldShape } from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

@Service()
export default class NotEmptyRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.NOT_EMPTY
  readonly label = 'Não vazio'
  readonly requiresConfig = false

  // Empty applies to any type (blank text, a list without items, an absent
  // value): since field creation checks `appliesTo`, the
  // rule tied to text refused NOT_EMPTY on a multiple DROPDOWN.
  appliesTo(field: ValidationFieldShape): boolean {
    return field.type !== FIELD_TYPE.HTML_CONTENT
  }

  // The rule is synchronous; the contract is `Promise` because some rules query
  // the database (`FieldValidationRuleBase`).
  validate(value: RowPayloadValue | undefined): Promise<FieldFailure | null> {
    return Promise.resolve(this.failureOf(value))
  }

  private failureOf(value: RowPayloadValue | undefined): FieldFailure | null {
    if (this.isEmpty(value)) return 'row.value_not_empty'
    if (typeof value === 'string' && value.trim() === '')
      return 'row.value_not_empty'
    return null
  }
}
