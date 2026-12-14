import { ACCESS_DENIAL } from '@lowcodejs/shared'
import type { AccessDenial } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * The access denial to the exported or imported table as an HTTP response, in the extension itself (DECISIONS #58: an extension does not
 * import `features/`, and the `exceptions/` envelope does not translate a service
 * fact). `openapi:generate` descends down to these functions from whoever
 * calls them.
 */
export function accessDenialException(
  t: Translate,
  denial: AccessDenial,
): HTTPException {
  const BY_DENIAL = {
    [ACCESS_DENIAL.UNAUTHENTICATED]: (): HTTPException =>
      HTTPException.Unauthorized(
        t('http.user_not_authenticated'),
        'AUTHENTICATION_REQUIRED',
      ),
    [ACCESS_DENIAL.NO_USER]: (): HTTPException =>
      HTTPException.Forbidden(t('common.user_not_found'), 'FORBIDDEN'),
    [ACCESS_DENIAL.USER_NOT_ACTIVE]: (): HTTPException =>
      HTTPException.Forbidden(t('http.user_not_active'), 'USER_NOT_ACTIVE'),
    [ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS]: (): HTTPException =>
      HTTPException.Forbidden(
        t('http.insufficient_permissions'),
        'INSUFFICIENT_PERMISSIONS',
      ),
    [ACCESS_DENIAL.TABLE_REQUIRED]: (): HTTPException =>
      HTTPException.BadRequest(t('http.table_required'), 'TABLE_REQUIRED'),
    // A hidden table answers like a missing one (`backend.md` §4.6).
    [ACCESS_DENIAL.TABLE_HIDDEN]: (): HTTPException =>
      HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
  } satisfies Record<AccessDenial, () => HTTPException>

  return BY_DENIAL[denial]()
}
