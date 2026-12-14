import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * A validation rule the field type does not take (`firstInapplicable`): the
 * same 422 on create and update, of the root field and of the group one.
 */
export function fieldValidationInapplicableException(
  t: Translate,
  rule: string,
): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('field.invalid_field_validation'),
    'INVALID_FIELD_VALIDATION',
    {
      validations: t({
        key: 'field.field_error_rule_not_applicable',
        params: { rule },
      }),
    },
  )
}
