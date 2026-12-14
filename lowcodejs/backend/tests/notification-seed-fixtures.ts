import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import type { Notification } from '@lowcodejs/shared'

import { stores } from '#tests/stores-fixtures'

/**
 * A notification written straight into the store, as `NotificationService.notify`
 * does: the fixture of the five `/notifications` routes.
 */
export async function seedNotification(
  userId: string,
  title: string,
  read = false,
): Promise<Notification> {
  return stores.notification.create({
    userId,
    type: NOTIFICATION_TYPE.GENERIC,
    title,
    body: null,
    action: null,
    source: null,
    actorUserId: null,
    read,
    readAt: null,
  })
}
