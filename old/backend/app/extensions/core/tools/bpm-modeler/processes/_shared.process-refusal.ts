import { ACCESS_DENIAL, Slug } from '@lowcodejs/shared'
import type { AccessDenial, TableProvisionRefusal } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * The access denial and the refusal to provision a BPM table as an HTTP response, in the extension itself (DECISIONS #58: an extension does not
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

/** The table provisioning refusal (`Table.provisionRefusal`): the 422 of a table or field slug. */
export function tableProvisionException(
  t: Translate,
  refusal: TableProvisionRefusal,
): HTTPException {
  if (refusal.code === 'UNSAFE_FIELD_SLUG') {
    return HTTPException.UnprocessableEntity(
      t('http.invalid_field_slug'),
      'INVALID_FIELD_SLUG',
      { slug: Slug.UNSAFE_REASON },
    )
  }
  let reason = Slug.UNSAFE_REASON
  if (refusal.code === 'INVALID_TABLE_SLUG') reason = refusal.reason
  return HTTPException.UnprocessableEntity(
    t('http.invalid_table_slug'),
    'INVALID_TABLE_SLUG',
    { slug: reason },
  )
}
