import { ACCESS_DENIAL, TABLE_ID_DENIAL } from '@lowcodejs/shared'
import type { AccessDenial, TableIdDenial } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * The table access denial as an HTTP response. `PermissionService`
 * returns only the reason; the literal lives here, for the use-cases of the modules that
 * ask about a table, and `openapi:generate` descends down to this function from
 * whoever calls it. The access middleware and the extensions translate in their own
 * table (DECISIONS #58).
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
    // Same status, code and message as the missing slug, so the answer never
    // tells a stranger the table exists (`backend.md` §4.6).
    [ACCESS_DENIAL.TABLE_HIDDEN]: (): HTTPException =>
      HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
  } satisfies Record<AccessDenial, () => HTTPException>

  return BY_DENIAL[denial]()
}

/** The denial of `accessToTableId`: the access ones, and the non-existent table. */
export function tableIdDenialException(
  t: Translate,
  denial: TableIdDenial,
): HTTPException {
  if (denial === TABLE_ID_DENIAL.TABLE_NOT_FOUND) {
    return accessDenialException(t, ACCESS_DENIAL.TABLE_HIDDEN)
  }
  return accessDenialException(t, denial)
}
