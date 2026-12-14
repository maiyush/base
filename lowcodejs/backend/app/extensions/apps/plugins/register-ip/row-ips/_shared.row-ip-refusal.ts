import { ROW_ACCESS_REFUSAL } from '@lowcodejs/shared'
import type { RowNotFound, RowWriteRestricted } from '@lowcodejs/shared'

import { type Message, I18nText } from '#core/i18n'
import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * The refusal of `assertCanWriteParentRow` as an HTTP response, in the extension
 * itself (DECISIONS #58): outside the channel it is 404; the guard denying, 403, with the
 * guard's sentence when it wrote one.
 */
export function rowParentWriteException(
  t: Translate,
  refusal: RowNotFound | RowWriteRestricted,
): HTTPException {
  if (refusal.code === ROW_ACCESS_REFUSAL.ROW_NOT_FOUND) {
    return HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND')
  }
  let message: Message = 'http.access_denied'
  if (refusal.reason) message = I18nText.untranslated(refusal.reason)
  return HTTPException.Forbidden(t(message), 'ROW_WRITE_RESTRICTED')
}
