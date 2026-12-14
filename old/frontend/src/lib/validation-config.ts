import type { FieldValidationConfigValue } from '@lowcodejs/shared'

/**
 * The `config` of a field validation rule, as the API stores it: a loose map
 * (`FieldValidationConfigValue` is text, number, boolean or a list), one key
 * per rule parameter (`min`/`max` of IS_IN_RANGE, `values` of IS_NOT). This is
 * the boundary that reads a parameter in the shape the rule needs
 * (`typescript.md` §2.1); the field editor and the form validator both read
 * through here, and nobody else checks the type of a config value.
 */

/**
 * A numeric parameter: a number, or text that is one. `undefined` is the
 * missing key (`config.min` without a minimum), and like any other non-numeric
 * value it is `null`.
 */
export function validationConfigNumber(
  input: FieldValidationConfigValue | undefined,
): number | null {
  if (typeof input === 'number' && !Number.isNaN(input)) return input
  if (typeof input === 'string' && input.trim() !== '') {
    const parsed = Number(input)
    if (!Number.isNaN(parsed)) return parsed
  }
  return null
}

/** A list parameter (`values` of IS_NOT); anything else is an empty list. */
export function validationConfigList(
  input: FieldValidationConfigValue | undefined,
): Array<string | number> {
  if (Array.isArray(input)) return input
  return []
}
