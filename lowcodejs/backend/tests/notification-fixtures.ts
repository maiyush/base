import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import type { Notification } from '@lowcodejs/shared'

import type { NotificationMemoryRepository } from '#repositories/notification/notification.memory.repository'

/** The instant every notification unit spec runs at. */
export const NOTIFICATION_NOW = new Date('2026-10-16T12:00:00Z')

export const OWNER_ID = 'user-owner'
export const OTHER_ID = 'user-other'

/** One unread notification for `userId` in the memory repository. */
export async function deliverOne(
  notifications: NotificationMemoryRepository,
  userId: string,
  title = 'Aviso',
): Promise<Notification> {
  const [notification] = await notifications.deliver({
    recipients: [userId],
    type: NOTIFICATION_TYPE.GENERIC,
    title,
  })
  if (!notification) throw new Error('memory repository delivered nothing')
  return notification
}
