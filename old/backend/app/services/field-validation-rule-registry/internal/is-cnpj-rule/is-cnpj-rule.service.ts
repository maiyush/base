import { Cnpj, FIELD_VALIDATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import { StringFormatRuleBase } from '#services/field-validation/string-format-rule.base'

@Service()
export default class IsCnpjRuleService extends StringFormatRuleBase {
  readonly key = FIELD_VALIDATION.IS_CNPJ
  readonly label = 'É CNPJ'

  protected readonly regex = Cnpj.STORED
  protected readonly message: FieldFailure = { rule: 'cnpjMask' }
  protected override readonly check = Cnpj.isValid
  protected override readonly checkMessage: FieldFailure = {
    rule: 'cnpjCheckDigit',
  }
}
