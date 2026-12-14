import { FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { FieldValidationConfig, RowPayloadValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { FieldFailure } from '#services/field-failure/field-failure.service'
import type {
  ValidationContext,
  ValidationFieldShape,
} from '#services/field-validation/field-validation-rule.base'
import { FieldValidationRuleBase } from '#services/field-validation/field-validation-rule.base'

// "Usuário existe": the value (id or e-mail) must match an existing
// user. Supports a USER field (array of ids) and TEXT_SHORT (id/e-mail).
@Service()
export default class UserExistsRuleService extends FieldValidationRuleBase {
  readonly key = FIELD_VALIDATION.USER_EXISTS
  readonly label = 'Usuário existe'
  readonly requiresConfig = false

  appliesTo(field: ValidationFieldShape): boolean {
    return (
      field.type === FIELD_TYPE.TEXT_SHORT || field.type === FIELD_TYPE.USER
    )
  }

  async validate(
    value: RowPayloadValue | undefined,
    _config: FieldValidationConfig,
    context: ValidationContext,
  ): Promise<FieldFailure | null> {
    if (this.isEmpty(value)) return null

    for (const candidate of this.idCandidates(value)) {
      const exists = await context.deps.userExistsByIdOrEmail(candidate)
      if (!exists) return 'common.user_not_found'
    }
    return null
  }
}
