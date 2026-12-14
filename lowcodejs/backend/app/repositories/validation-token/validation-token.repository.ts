import type {
  ValidationToken,
  ValidationTokenPurpose,
} from '#domain/validation-token/validation-token.entity'

/** The code an account typed, already hashed, for one purpose. */
export type ValidationTokenCodeCriteria = {
  readonly user: string
  /** The HMAC of the typed code (`ValidationTokenService.hashCode`). */
  readonly code: string
  readonly purpose: ValidationTokenPurpose
}

/** The validated code a password change spends. */
export type ValidationTokenSpendCriteria = {
  readonly user: string
  readonly purpose: ValidationTokenPurpose
  /** `ValidationToken.validatedSince`: an older validation does not count. */
  readonly validatedSince: Date
}

/**
 * The one-time codes (`domain.md` §5). Global by design (ADR 0004): no
 * workspace in any lookup. The account goes into every lookup, so a code only
 * ever matches its own account.
 */
export abstract class ValidationTokenRepository {
  /** A fresh id for `ValidationToken.create`. */
  abstract nextId(): string

  abstract create(token: ValidationToken): Promise<void>

  /** The live code of the account with that hash, whatever its status. */
  abstract findByCode(
    criteria: ValidationTokenCodeCriteria,
  ): Promise<ValidationToken | null>

  /** Writes the status the entity is in. */
  abstract save(token: ValidationToken): Promise<void>

  /**
   * Retires every code of the account still `REQUESTED` for the purpose: one
   * valid code at a time.
   */
  abstract expireRequested(
    user: string,
    purpose: ValidationTokenPurpose,
  ): Promise<void>

  /**
   * Writes the redeemed status only while the code is still `REQUESTED`, in
   * one operation: of concurrent calls with the same code, one wins (`true`)
   * and the others lose (`false`).
   */
  abstract claim(token: ValidationToken): Promise<boolean>

  /**
   * Spends the latest code validated within the window, in one operation, so
   * two concurrent requests never spend the same code. `false` when there is
   * none.
   */
  abstract spendValidated(
    criteria: ValidationTokenSpendCriteria,
  ): Promise<boolean>
}
