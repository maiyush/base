import type { Translate } from '#core/i18n'
import type { ValidationTokenRedeemError } from '#domain/validation-token/validation-token.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The recovery code facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */

/**
 * No live code for the account. The same answer for a missing e-mail, an
 * account in the trash and a wrong code: none confirms anything about
 * someone else's account.
 */
export function validationTokenNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('user.validation_token_not_found'),
    'VALIDATION_TOKEN_NOT_FOUND',
  )
}

/** The account spent its attempts: the current code died with them. */
export function validationTokenAttemptsException(t: Translate): HTTPException {
  return HTTPException.TooManyRequests(
    t('user.too_many_code_requests'),
    'TOO_MANY_REQUESTS',
  )
}

/** The code was already used, or a concurrent call used it first. */
export function validationTokenUsedException(t: Translate): HTTPException {
  return HTTPException.Conflict(
    t('user.validation_token_already_used'),
    'VALIDATION_TOKEN_ALREADY_USED',
  )
}

export function validationTokenRedeemException(
  t: Translate,
  error: ValidationTokenRedeemError,
): HTTPException {
  const BY_CODE = {
    VALIDATION_TOKEN_ALREADY_USED: (): HTTPException =>
      validationTokenUsedException(t),
    VALIDATION_TOKEN_EXPIRED: (): HTTPException =>
      HTTPException.Gone(
        t('user.validation_code_expired'),
        'VALIDATION_TOKEN_EXPIRED',
      ),
    // Lapsed on this very call: the same answer as an expired one.
    VALIDATION_TOKEN_LAPSED: (): HTTPException =>
      HTTPException.Gone(
        t('user.validation_code_expired'),
        'VALIDATION_TOKEN_EXPIRED',
      ),
  } satisfies Record<ValidationTokenRedeemError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
