import { Phone, FIELD_VALIDATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import { StringFormatRuleBase } from '#services/field-validation/string-format-rule.base'

@Service()
export default class IsPhoneRuleService extends StringFormatRuleBase {
  readonly key = FIELD_VALIDATION.IS_PHONE
  readonly label = 'É telefone'

  protected readonly regex = Phone.STORED
  protected readonly message: FieldFailure = { rule: 'phoneFormat' }
}
