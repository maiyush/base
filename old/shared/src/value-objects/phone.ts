import { left, right } from '../either.js'
import type { Either } from '../either.js'
import { CheckDigits } from './check-digits.js'

export type PhoneError = { readonly code: 'PHONE_INVALID' }

/**
 * A Brazilian phone with area code, landline or mobile. Stored with digits only; the
 * mask belongs to the screen (`format`) and comes into the validator through `parse`, as in
 * `Cpf`.
 */
export class Phone {
  /** The screen mask: `(XX) XXXX-XXXX` or `(XX) XXXXX-XXXX`, the space optional. */
  static readonly PATTERN = /^\(\d{2}\)\s?\d{4,5}-\d{4}$/

  /** What the PHONE format field stores: area code and number, 10 or 11 digits. */
  static readonly STORED = /^\d{10,11}$/

  private constructor(readonly value: string) {}

  static create(raw: string): Either<PhoneError, Phone> {
    if (!Phone.isValid(raw)) return left({ code: 'PHONE_INVALID' })
    return right(new Phone(raw))
  }

  static readonly isValid = (raw: string): boolean => {
    return Phone.STORED.test(raw)
  }

  /** The validator's `.parse()`: the masked phone becomes the digits. */
  static readonly parse = (value: unknown): unknown => {
    if (typeof value !== 'string' || !Phone.PATTERN.test(value)) return value
    return CheckDigits.only(value)
  }

  /** The stored value in the screen mask; what is not a phone goes out as it came. */
  static readonly display = (raw: string): string => {
    if (!Phone.isValid(raw)) return raw
    return new Phone(raw).format()
  }

  format(): string {
    const v = this.value
    return `(${v.slice(0, 2)}) ${v.slice(2, -4)}-${v.slice(-4)}`
  }

  equals(other: Phone): boolean {
    return this.value === other.value
  }
}
