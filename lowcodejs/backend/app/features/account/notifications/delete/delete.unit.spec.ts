import { describe, expect, it } from 'vitest'

import { NotificationMemoryRepository } from '#repositories/notification/notification.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import {
  NOTIFICATION_NOW,
  OTHER_ID,
  OWNER_ID,
  deliverOne,
} from '#tests/notification-fixtures'

import AccountNotificationDeleteUseCase from './delete.use-case'

function build(
  notifications: NotificationMemoryRepository,
): AccountNotificationDeleteUseCase {
  return new AccountNotificationDeleteUseCase(
    notifications,
    new DateFake(NOTIFICATION_NOW),
    new I18nService(),
  )
}

describe('notifications > delete', () => {
  it("sends the owner's notification to the trash", async () => {
    const notifications = new NotificationMemoryRepository()
    const notification = await deliverOne(notifications, OWNER_ID)

    const result = await build(notifications).execute({
      _id: notification._id,
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toEqual({ ok: true })
    expect(await notifications.detail(notification._id)).toMatchObject({
      trashed: true,
      trashedAt: NOTIFICATION_NOW,
    })
  })

  it('answers 404 for a notification already in the trash', async () => {
    const notifications = new NotificationMemoryRepository()
    const notification = await deliverOne(notifications, OWNER_ID)
    const useCase = build(notifications)
    await useCase.execute({ _id: notification._id, actor: actorOf(OWNER_ID) })

    const result = await useCase.execute({
      _id: notification._id,
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'NOTIFICATION_NOT_FOUND',
    })
  })

  it("answers 404 for another user's notification and leaves it", async () => {
    const notifications = new NotificationMemoryRepository()
    const notification = await deliverOne(notifications, OTHER_ID)

    const result = await build(notifications).execute({
      _id: notification._id,
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'NOTIFICATION_NOT_FOUND',
    })
    expect(await notifications.detail(notification._id)).toMatchObject({
      trashed: false,
    })
  })
})
