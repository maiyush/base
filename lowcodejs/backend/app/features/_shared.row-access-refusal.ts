import { ROW_ACCESS_REFUSAL } from '@lowcodejs/shared'
import type { RowNotFound, RowWriteRestricted } from '@lowcodejs/shared'

import { type Message, I18nText } from '#core/i18n'
import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * The refusals of `RowAccessGuardService` as an HTTP response. The service returns
 * only the reason; the literal lives here, for the row and group item routes and
 * the row translations in `features/_shared.row-*`. One function per service
 * question, so the route does not document another's refusal.
 */
export function rowWriteRestrictedException(
  t: Translate,
  refusal: RowWriteRestricted,
): HTTPException {
  // The guard sentence (forum rule, table script) does not come from the catalog:
  // it comes out as it was written.
  let message: Message = 'http.access_denied'
  if (refusal.reason) message = I18nText.untranslated(refusal.reason)
  return HTTPException.Forbidden(t(message), 'ROW_WRITE_RESTRICTED')
}

/** `assertCanWriteParentRow`: outside the channel is 404; a denying guard, 403. */
export function rowParentWriteException(
  t: Translate,
  refusal: RowNotFound | RowWriteRestricted,
): HTTPException {
  if (refusal.code === ROW_ACCESS_REFUSAL.ROW_NOT_FOUND) {
    return HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND')
  }
  return rowWriteRestrictedException(t, refusal)
}
