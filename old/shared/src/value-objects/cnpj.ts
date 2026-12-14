import { left, right } from '../either.js'
import type { Either } from '../either.js'
import { CheckDigits } from './check-digits.js'

export type CnpjError = { readonly code: 'CNPJ_INVALID' }

/**
 * CNPJ: validates when born through the check digit and keeps only the digits. The
 * stored format (`isStored`) and the digit (`isValid`) are separate questions,
 * and the mask comes in through `parse`, as in `Cpf`.
 */
export class Cnpj {
  /** The screen mask: `00.000.000/0000-00`. */
  static readonly MASK = /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/

  /** What the CNPJ format field stores: the 14 digits. */
  static readonly STORED = /^\d{14}$/

  private static readonly WEIGHTS: Readonly<
    Record<number, ReadonlyArray<number>>
  > = {
    12: [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    13: [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  }

  private constructor(readonly value: string) {}

  static create(raw: string): Either<CnpjError, Cnpj> {
    if (!Cnpj.isValid(raw)) return left({ code: 'CNPJ_INVALID' })
    return right(new Cnpj(CheckDigits.only(raw)))
  }

  static readonly isStored = (raw: string): boolean => {
    return Cnpj.STORED.test(raw)
  }

  /** The validator's `.parse()`: the masked CNPJ becomes the digits. */
  static readonly parse = (value: unknown): unknown => {
    if (typeof value !== 'string' || !Cnpj.MASK.test(value)) return value
    return CheckDigits.only(value)
  }

  /** CNPJ check digit: weight table and `11 - remainder`, with a remainder < 2 becoming 0. */
  static readonly isValid = (raw: string): boolean => {
    return CheckDigits.matches({
      value: raw,
      length: 14,
      digitFor: (digits: string, length: number) =>
        Cnpj.digitFor(digits, length),
    })
  }

  private static digitFor(digits: string, length: number): number {
    const weights = Cnpj.WEIGHTS[length] ?? []
    let sum = 0
    for (let i = 0; i < length; i += 1) {
      sum += Number(digits[i]) * (weights[i] ?? 0)
    }
    const rest = sum % 11
    if (rest < 2) return 0
    return 11 - rest
  }

  /** The stored value in the screen mask; what is not a CNPJ goes out as it came. */
  static readonly display = (raw: string): string => {
    if (!Cnpj.isStored(raw)) return raw
    return new Cnpj(raw).format()
  }

  format(): string {
    const v = this.value
    return `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5, 8)}/${v.slice(8, 12)}-${v.slice(12)}`
  }

  equals(other: Cnpj): boolean {
    return this.value === other.value
  }
}
