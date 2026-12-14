import { describe, expect, it } from 'vitest'

import { NotificationMemoryRepository } from '#repositories/notification/notification.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import {
  NOTIFICATION_NOW,
  OTHER_ID,
  OWNER_ID,
  deliverOne,
} from '#tests/notification-fixtures'

import AccountNotificationUnreadCountUseCase from './unread-count.use-case'

describe('notifications > unread-count', () => {
  it("counts the owner's live unread notifications only", async () => {
    const notifications = new NotificationMemoryRepository()
    await deliverOne(notifications, OWNER_ID)
    await deliverOne(notifications, OTHER_ID)

    const read = await deliverOne(notifications, OWNER_ID)
    const readOne = await notifications.findActiveOwned(read._id, OWNER_ID)
    readOne?.markAsRead(NOTIFICATION_NOW)
    if (readOne) await notifications.save(readOne)

    const trashed = await deliverOne(notifications, OWNER_ID)
    const trashedOne = await notifications.findActiveOwned(
      trashed._id,
      OWNER_ID,
    )
    trashedOne?.sendToTrash(NOTIFICATION_NOW)
    if (trashedOne) await notifications.save(trashedOne)

    const result = await new AccountNotificationUnreadCountUseCase(
      notifications,
      new I18nService(),
    ).execute({ actor: actorOf(OWNER_ID) })

    expect(result.value).toEqual({ count: 1 })
  })
})
