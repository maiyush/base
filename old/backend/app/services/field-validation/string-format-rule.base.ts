import { type ValueTest } from '@lowcodejs/shared'
import { FIELD_TYPE } from '@lowcodejs/shared'
import type { RowPayloadValue } from '@lowcodejs/shared'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type { ValidationFieldShape } from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

/**
 * Base of the rules that only check the format of a TEXT_SHORT against a regex.
 * Eight rules repeated the same prologue (`requiresConfig = false`, the same
 * `appliesTo` and the two empty-value / non-string guards); here they
 * only declare `key`, `label`, `regex` and `message`.
 */
export abstract class StringFormatRuleBase extends FieldValidationRuleBase {
  readonly requiresConfig = false

  protected abstract readonly regex: ValueTest
  protected abstract readonly message: FieldFailure
  /** Check beyond the mask (CPF/CNPJ check digit). */
  protected readonly check: ((value: string) => boolean) | null = null
  protected readonly checkMessage: FieldFailure | null = null

  appliesTo(field: ValidationFieldShape): boolean {
    return field.type === FIELD_TYPE.TEXT_SHORT
  }

  // The rule is synchronous; the contract is `Promise` because some rules query
  // the database (`FieldValidationRuleBase`).
  validate(value: RowPayloadValue | undefined): Promise<FieldFailure | null> {
    return Promise.resolve(this.failureOf(value))
  }

  private failureOf(value: RowPayloadValue | undefined): FieldFailure | null {
    if (this.isEmpty(value)) return null
    if (typeof value !== 'string') return null
    if (!this.regex.test(value)) return this.message
    if (this.check && !this.check(value))
      return this.checkMessage ?? this.message
    return null
  }
}
