import type { Translate } from '#core/i18n'
import type { UserSessionError } from '#domain/user/user.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The account facts the session routes answer (`domain.md` §2). One function
 * per question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function accountSessionException(
  t: Translate,
  error: UserSessionError,
): HTTPException {
  const BY_CODE = {
    USER_INACTIVE: (): HTTPException =>
      HTTPException.Unauthorized(t('user.inactive'), 'USER_INACTIVE'),
  } satisfies Record<UserSessionError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
