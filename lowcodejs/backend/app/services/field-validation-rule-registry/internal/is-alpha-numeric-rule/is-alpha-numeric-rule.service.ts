import { ALPHA_NUMERIC_REGEX } from '@lowcodejs/shared'
import { FIELD_VALIDATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import { StringFormatRuleBase } from '#services/field-validation/string-format-rule.base'

@Service()
export default class IsAlphaNumericRuleService extends StringFormatRuleBase {
  readonly key = FIELD_VALIDATION.IS_ALPHA_NUMERIC
  readonly label = 'É alfanumérico'

  protected readonly regex = ALPHA_NUMERIC_REGEX
  protected readonly message: FieldFailure = 'row.value_alpha_numeric'
}
