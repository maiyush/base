import { CheckDigits } from './check-digits.js'
import { Cnpj } from './cnpj.js'
import { Cpf } from './cpf.js'
import { Phone } from './phone.js'
import { FIELD_FORMAT } from '../enums/field-format.js'
import { FIELD_VALIDATION } from '../enums/field.js'

type MaskedValueObject = {
  readonly parse: (value: unknown) => unknown
  readonly display: (raw: string) => string
}

/**
 * The text that is stored as digits only and shown in the mask: CPF, CNPJ and
 * phone (`tooling.md` §0.1). Keyed by the field format and by the
 * configurable rule of the same name (`CPF`/`IS_CPF`), which store the same way.
 */
export class MaskedText {
  private static readonly BY_KEY: Readonly<
    Record<string, MaskedValueObject | undefined>
  > = {
    [FIELD_FORMAT.CPF]: Cpf,
    [FIELD_FORMAT.CNPJ]: Cnpj,
    [FIELD_FORMAT.PHONE]: Phone,
    [FIELD_VALIDATION.IS_CPF]: Cpf,
    [FIELD_VALIDATION.IS_CNPJ]: Cnpj,
    [FIELD_VALIDATION.IS_PHONE]: Phone,
  }

  /** Does the format (or the rule) store digits only? */
  static has(key: string | null | undefined): boolean {
    if (!key) return false
    return MaskedText.BY_KEY[key] !== undefined
  }

  /** The masked value becomes the digits; the rest passes as it came. */
  static parse(key: string | null | undefined, value: unknown): unknown {
    if (!key) return value
    const valueObject = MaskedText.BY_KEY[key]
    if (!valueObject) return value
    return valueObject.parse(value)
  }

  /** The `parse` of a text (an input value): always comes out as text. */
  static stored(key: string | null | undefined, value: string): string {
    const parsed = MaskedText.parse(key, value)
    if (typeof parsed !== 'string') return value
    return parsed
  }

  /** The stored value in the screen mask (and the export's). */
  static display(key: string | null | undefined, raw: string): string {
    if (!key) return raw
    const valueObject = MaskedText.BY_KEY[key]
    if (!valueObject) return raw
    return valueObject.display(raw)
  }

  /**
   * The filter or search term compared to the stored value: only the digits of
   * what was typed (`529.982` finds `52998224725`). A term without any digit
   * stays as it came and matches nothing.
   */
  static searchTerm(term: string): string {
    const digits = CheckDigits.only(term)
    if (digits === '') return term
    return digits
  }
}
