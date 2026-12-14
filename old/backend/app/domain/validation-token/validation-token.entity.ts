import { TOKEN_STATUS } from '@lowcodejs/shared'
import type { TOKEN_PURPOSE, ValueOf } from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type { ValidationTokenRedeemError } from './validation-token.errors'

export type ValidationTokenStatus = ValueOf<typeof TOKEN_STATUS>

export type ValidationTokenPurpose = ValueOf<typeof TOKEN_PURPOSE>

export type ValidationTokenProps = {
  readonly id: string
  /** The account the code was asked for. */
  readonly user: string
  /** The HMAC of the code, never the code in clear. */
  readonly code: string
  status: ValidationTokenStatus
  readonly purpose: ValidationTokenPurpose
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a new code is born with. */
export type ValidationTokenCreateInput = {
  readonly id: string
  readonly user: string
  readonly code: string
  readonly purpose: ValidationTokenPurpose
}

const MINUTE_MS = 60 * 1000

/**
 * A one-time code sent by e-mail: asked for (`REQUESTED`), validated once
 * (`VALIDATED`), and then spent or lapsed (`EXPIRED`). Global by design: it is
 * born and dies on public routes, before there is any workspace to choose
 * (ADR 0004). Persistence is the `ValidationTokenRepository`.
 */
export class ValidationToken {
  /**
   * Lifetime of the code, in minutes: the window to validate it and, once
   * validated, to finish the password change. The same window on purpose, and
   * not the session's.
   */
  static readonly LIFETIME_MINUTES = 10

  private constructor(private readonly props: ValidationTokenProps) {}

  /** Born `REQUESTED`; the stamps come from the database. */
  static create(input: ValidationTokenCreateInput): ValidationToken {
    return new ValidationToken({
      id: input.id,
      user: input.user,
      code: input.code,
      purpose: input.purpose,
      status: TOKEN_STATUS.REQUESTED,
      createdAt: null,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository. */
  static restore(props: ValidationTokenProps): ValidationToken {
    return new ValidationToken({ ...props })
  }

  /**
   * The oldest validation a password change still accepts: the access token
   * lasts 24h, and without this ceiling a cookie forgotten on a borrowed
   * browser would change the password the next day.
   */
  static validatedSince(now: Date): Date {
    return new Date(
      now.getTime() - ValidationToken.LIFETIME_MINUTES * MINUTE_MS,
    )
  }

  /**
   * The code is used: a spent one refuses (single use), an expired one
   * refuses, and one older than the lifetime expires now. Otherwise it turns
   * `VALIDATED`; the repository writes that only if nobody got there first.
   */
  redeem(now: Date): Either<ValidationTokenRedeemError, ValidationToken> {
    if (this.props.status === TOKEN_STATUS.VALIDATED)
      return left({ code: 'VALIDATION_TOKEN_ALREADY_USED' })

    if (this.props.status === TOKEN_STATUS.EXPIRED)
      return left({ code: 'VALIDATION_TOKEN_EXPIRED' })

    if (this.lapsedAt(now)) {
      this.props.status = TOKEN_STATUS.EXPIRED
      return left({ code: 'VALIDATION_TOKEN_LAPSED' })
    }

    this.props.status = TOKEN_STATUS.VALIDATED
    return right(this)
  }

  private lapsedAt(now: Date): boolean {
    if (!this.props.createdAt) return false
    const elapsedMinutes =
      (now.getTime() - this.props.createdAt.getTime()) / MINUTE_MS
    return elapsedMinutes > ValidationToken.LIFETIME_MINUTES
  }

  get id(): string {
    return this.props.id
  }

  snapshot(): Readonly<ValidationTokenProps> {
    return { ...this.props }
  }
}
