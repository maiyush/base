import type { ValueOf } from './common.js'
import type { Field, FieldValidationSetting } from './field.js'
import { FIELD_FORMAT } from '../enums/field-format.js'
import { FIELD_TYPE } from '../enums/field-type.js'
import type { FIELD_VALIDATION } from '../enums/field.js'

// Pure value validation regexes, database agnostic. They are the single source
// reused by the rules of `services/field/field-validation/rules/*` (the single
// validation layer). E-mail, phone, CPF, CNPJ and slug are value objects of
// `@lowcodejs/shared` (`Email.PATTERN`, `Cpf.MASK`, `Cpf.isValid`...), the same
// rule on both sides.
export const URL_REGEX = /^https?:\/\/.+/
export const ALPHA_NUMERIC_REGEX = /^[a-zA-Z0-9]+$/

/** Whoever validates a format only needs `test` — the regex or a rule with a check digit. */
export type ValueTest = { test(value: string): boolean }
export const INTEGER_REGEX = /^-?\d+$/
export const DECIMAL_REGEX = /^-?\d+(\.\d+)?$/
// A number (integer or decimal, signed). Reused by IS_NUMERIC and IS_IN_RANGE.
// It is the same regex as the decimal one, under the name of whoever uses it.
export const NUMERIC_REGEX = DECIMAL_REGEX

/** TEXT_SHORT formats that store a number: filter, sort and column compare the value. */
export const NUMERIC_FIELD_FORMATS: ReadonlySet<string> = new Set([
  FIELD_FORMAT.INTEGER,
  FIELD_FORMAT.DECIMAL,
])

// A number as it comes from a spreadsheet: optional currency prefix, thousands and decimal in
// `.` or `,`. The prefix and the sign stay in groups for the normalization below.
// The blank after the sign is only tried when there is a sign: two adjacent
// `\s*` loops split a run of blanks every possible way, O(n²) on `$` + many
// blanks + junk, reachable from a row value and an imported cell.
const LOCALIZED_NUMBER_REGEX =
  /^(?:R\$|US\$|\$|€)?\s*(?:(-)\s*)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?|\d+(?:[.,]\d+)?)$/

// A field slug becomes a **path** of the table's `_schema`: the `schema-builder` builds
// `{ [field.slug]: ... }`. In Mongo `.` nests and `$` opens an operator, so a
// slug with either of them creates a nested path or an invalid path.
//
// `Slug.PATTERN` already refuses them, but not every slug goes through it: the
// native ones (`_id`, `createdAt`, `trashedAt`) are camelCase and would fail. This is
// the minimum guard that applies to **all**, native ones included.
//
// The keys that reach the prototype go in as a whole path: `Slug.PATTERN`
// accepts `constructor`, and the sandbox and the raw row import write by the
// key into a plain object. What blocked it was a side effect of the
// schema-builder's `in` (`'constructor' in {}`), and not a guard. `prototype` is
// left out: in a plain object it is an inert own key, and the `in` always let it
// through, so there are fields with that slug working on installations.
export const UNSAFE_PATH_REGEX = /[.$]|^(?:__proto__|constructor)$/

// The table slug becomes a collection name (Mongo) or a table name (Postgres), and
// not an object key: there only `.` and `$` change the meaning of the name. A table
// named `constructor` may exist on an installation and keeps opening.
export const UNSAFE_COLLECTION_NAME_REGEX = /[.$]/

/** The pure value and field configuration rules, the same on both sides. */
export class FieldRules {
  /**
   * `"$ 1.234,56"`, `"R$ 651,11"`, `"1,234.56"` -> `"1234.56"`, in the format
   * `DECIMAL_REGEX` accepts. `null` when the whole cell is not a number.
   *
   * With `.` **and** `,`, the last one to appear is the decimal and the other the thousands. With
   * only one, it is the decimal — `ponytail:` `1.200` alone becomes `1.2`, and not 1200:
   * without the pair there is no way to know, and the decimal is what `DECIMAL_REGEX` already read.
   *
   * The single source for the file import and for the CSV `coerce`: both
   * did `parseFloat("1,5")` and wrote `1` without an error.
   */
  static parseLocalizedNumber(this: void, raw: string): string | null {
    const match = LOCALIZED_NUMBER_REGEX.exec(raw.trim())
    if (!match) return null

    const sign = match[1] ?? ''
    const digits = match[2] ?? ''

    const lastDot = digits.lastIndexOf('.')
    const lastComma = digits.lastIndexOf(',')

    let normalized = digits
    if (lastDot !== -1 && lastComma !== -1) {
      const decimal = Math.max(lastDot, lastComma)
      normalized =
        digits.slice(0, decimal).replace(/[.,]/g, '') +
        '.' +
        digits.slice(decimal + 1)
    } else if (lastComma !== -1) {
      normalized = digits.replace(',', '.')
    }

    const value = Number(sign + normalized)
    if (!Number.isFinite(value)) return null
    return String(value)
  }

  // mod-97 over the expanded numeric string (ISO 7064). A valid IBAN => 1.
  private static mod97(input: string): number {
    let remainder = 0
    for (const char of input) {
      remainder = (remainder * 10 + Number(char)) % 97
    }
    return remainder
  }

  /** IBAN: spaces and case normalized, length 15-34 and the mod-97. */
  static isValidIban(this: void, raw: string): boolean {
    const iban = raw.replace(/\s+/g, '').toUpperCase()
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false
    if (iban.length < 15 || iban.length > 34) return false

    // Moves the first 4 chars to the end and expands letters (A=10 ... Z=35).
    const rearranged = iban.slice(4) + iban.slice(0, 4)
    let expanded = ''
    for (const char of rearranged) {
      if (char >= '0' && char <= '9') {
        expanded += char
        continue
      }
      expanded += String(char.charCodeAt(0) - 55)
    }

    return FieldRules.mod97(expanded) === 1
  }

  /** Does the field have the validation rule configured (e.g. `IS_UNIQUE`)? */
  static hasValidation(
    field:
      | { readonly validations?: ReadonlyArray<FieldValidationSetting> | null }
      | null
      | undefined,
    rule: ValueOf<typeof FIELD_VALIDATION>,
  ): boolean {
    return Boolean(
      field?.validations?.some((validation) => validation.rule === rule),
    )
  }

  /**
   * A 1:1 relationship: neither this side nor the mirror is multiple. It is what makes
   * the FK of whoever keeps it unique. The role (`OWNS_FK`) and the trash filter stay
   * with the caller.
   */
  static isOneToOneOwner(
    field: Pick<Field, 'multiple' | 'relationship'>,
  ): boolean {
    return !field.multiple && !field.relationship?.mirror?.multiple
  }

  /** A password field: the written value is the hash, and it never goes out in a response. */
  static isPasswordField(
    this: void,
    field: Pick<Field, 'type' | 'format'>,
  ): boolean {
    return (
      field.type === FIELD_TYPE.TEXT_SHORT &&
      field.format === FIELD_FORMAT.PASSWORD
    )
  }
}
