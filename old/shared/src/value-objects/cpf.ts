import { left, right } from '../either.js'
import type { Either } from '../either.js'
import { CheckDigits } from './check-digits.js'

export type CpfError = { readonly code: 'CPF_INVALID' }

/**
 * CPF: validates when born through the check digit and keeps only the digits.
 *
 * Stored with digits only; the mask belongs to the screen (`format`). The format and the
 * digit are two questions: the CPF format field enforces the 11 digits
 * (`isStored`) and the digit (`isValid`) with different messages, and the same
 * rule serves the Zod validator (`shared/src/validator.ts`) and the backend row
 * payload (_standards/domain.md §3). Whoever arrives masked first goes
 * through `parse` (_doc-lib.md, "quem tira a mascara antes da regra").
 */
export class Cpf {
  /** The screen mask: `000.000.000-00`. */
  static readonly MASK = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/

  /** What the CPF format field stores: the 11 digits. */
  static readonly STORED = /^\d{11}$/

  private constructor(readonly value: string) {}

  static create(raw: string): Either<CpfError, Cpf> {
    if (!Cpf.isValid(raw)) return left({ code: 'CPF_INVALID' })
    return right(new Cpf(CheckDigits.only(raw)))
  }

  // The predicates are arrow properties, and not methods: they get passed loose
  // as a function (`check: Cpf.isValid`, `.filter(Email.isValid)`) without losing the
  // binding (typescript-eslint.io/rules/unbound-method).
  static readonly isStored = (raw: string): boolean => {
    return Cpf.STORED.test(raw)
  }

  /**
   * The validator's `.parse()`: the masked CPF becomes the digits; the rest passes
   * as it came, and the rule refuses it.
   */
  static readonly parse = (value: unknown): unknown => {
    if (typeof value !== 'string' || !Cpf.MASK.test(value)) return value
    return CheckDigits.only(value)
  }

  /**
   * CPF check digit. The mask alone let `123.456.789-00`
   * through. Decreasing weight and `(sum * 10) % 11`, with 10 becoming 0.
   */
  static readonly isValid = (raw: string): boolean => {
    return CheckDigits.matches({
      value: raw,
      length: 11,
      digitFor: (digits: string, length: number) =>
        Cpf.digitFor(digits, length),
    })
  }

  private static digitFor(digits: string, length: number): number {
    let sum = 0
    for (let i = 0; i < length; i += 1) {
      sum += Number(digits[i]) * (length + 1 - i)
    }
    const rest = (sum * 10) % 11
    if (rest === 10) return 0
    return rest
  }

  /** The stored value in the screen mask; what is not a CPF goes out as it came. */
  static readonly display = (raw: string): string => {
    if (!Cpf.isStored(raw)) return raw
    return new Cpf(raw).format()
  }

  format(): string {
    const v = this.value
    return `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}`
  }

  equals(other: Cpf): boolean {
    return this.value === other.value
  }
}
