import { left, right } from '../either.js'
import type { Either } from '../either.js'

export type EmailError = { readonly code: 'EMAIL_INVALID' }

/** E-mail: trimmed and lower case, equality by value (_standards/domain.md §3). */
export class Email {
  /**
   * Accepts what `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` accepted (a domain with a
   * dot that is neither the first nor the last character), written so the
   * engine does not try every cut of the domain: that form backtracked in
   * O(n²) with `a@` + many `.` + `@` and froze the event loop on an
   * imported cell.
   */
  static readonly PATTERN = /^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$/

  private constructor(readonly value: string) {}

  static create(raw: string): Either<EmailError, Email> {
    const normalized = raw.trim().toLowerCase()
    if (!Email.isValid(normalized)) return left({ code: 'EMAIL_INVALID' })
    return right(new Email(normalized))
  }

  static readonly isValid = (raw: string): boolean => {
    return Email.PATTERN.test(raw)
  }

  equals(other: Email): boolean {
    return this.value === other.value
  }
}
