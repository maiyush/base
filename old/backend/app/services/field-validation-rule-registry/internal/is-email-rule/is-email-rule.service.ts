import { Email, FIELD_VALIDATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import { StringFormatRuleBase } from '#services/field-validation/string-format-rule.base'

@Service()
export default class IsEmailRuleService extends StringFormatRuleBase {
  readonly key = FIELD_VALIDATION.IS_EMAIL
  readonly label = 'É e-mail'

  protected readonly regex = Email.PATTERN
  protected readonly message: FieldFailure = { rule: 'emailFormat' }
}
