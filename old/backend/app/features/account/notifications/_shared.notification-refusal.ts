import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * The notification refusals as HTTP answers. The entity refuses nothing
 * (`domain/notification/`): what is left is the lookup, scoped to the owner,
 * so another user's notification answers the same 404 as a missing one.
 */
export function notificationNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('notification.not_found'),
    'NOTIFICATION_NOT_FOUND',
  )
}
