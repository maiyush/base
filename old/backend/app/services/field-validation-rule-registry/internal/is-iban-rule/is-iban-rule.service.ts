import { FieldRules } from '@lowcodejs/shared'
import { FIELD_VALIDATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import { StringFormatRuleBase } from '#services/field-validation/string-format-rule.base'

// IBAN normalizes spaces and case before checking, so the raw mask does not
// refuse anything: the decision is the mod-97 of `FieldRules.isValidIban`.
const ANY_TEXT = { test: (): boolean => true }

@Service()
export default class IsIbanRuleService extends StringFormatRuleBase {
  readonly key = FIELD_VALIDATION.IS_IBAN
  readonly label = 'É IBAN'

  protected readonly regex = ANY_TEXT
  protected readonly message: FieldFailure = 'row.value_iban'
  protected override readonly check = FieldRules.isValidIban
}
