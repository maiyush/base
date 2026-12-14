import { URL_REGEX } from '@lowcodejs/shared'
import { FIELD_VALIDATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import { StringFormatRuleBase } from '#services/field-validation/string-format-rule.base'

@Service()
export default class IsUrlRuleService extends StringFormatRuleBase {
  readonly key = FIELD_VALIDATION.IS_URL
  readonly label = 'É URL'

  protected readonly regex = URL_REGEX
  protected readonly message: FieldFailure = 'row.value_url_format'
}
