import { Cpf, FIELD_VALIDATION } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import { StringFormatRuleBase } from '#services/field-validation/string-format-rule.base'

@Service()
export default class IsCpfRuleService extends StringFormatRuleBase {
  readonly key = FIELD_VALIDATION.IS_CPF
  readonly label = 'É CPF'

  protected readonly regex = Cpf.STORED
  protected readonly message: FieldFailure = { rule: 'cpfMask' }
  protected override readonly check = Cpf.isValid
  protected override readonly checkMessage: FieldFailure = {
    rule: 'cpfCheckDigit',
  }
}
