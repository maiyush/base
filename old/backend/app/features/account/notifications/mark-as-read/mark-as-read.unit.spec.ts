import { NOTIFICATION_EVENT } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { NotificationMemoryRepository } from '#repositories/notification/notification.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { NotificationSocketFake } from '#services/notification-socket/notification-socket.fake'
import { actorOf } from '#tests/actor-fixtures'
import {
  NOTIFICATION_NOW,
  OTHER_ID,
  OWNER_ID,
  deliverOne,
} from '#tests/notification-fixtures'

import AccountNotificationMarkAsReadUseCase from './mark-as-read.use-case'

describe('notifications > mark-as-read', () => {
  it('marks it read, answers it as stored and tells the owner online', async () => {
    const notifications = new NotificationMemoryRepository()
    const socket = new NotificationSocketFake()
    const useCase = new AccountNotificationMarkAsReadUseCase(
      socket,
      notifications,
      new DateFake(NOTIFICATION_NOW),
      new I18nService(),
    )
    const notification = await deliverOne(notifications, OWNER_ID)

    const result = await useCase.execute({
      _id: notification._id,
      actor: actorOf(OWNER_ID),
    })

    const stored = await notifications.detail(notification._id)
    expect(stored).toMatchObject({ read: true, readAt: NOTIFICATION_NOW })
    expect(result.value).toEqual(stored)
    expect(socket.pushed).toEqual([
      {
        userId: OWNER_ID,
        event: NOTIFICATION_EVENT.READ,
        payload: { _id: notification._id },
      },
    ])
  })

  it("answers 404 for another user's notification, untouched and silent", async () => {
    const notifications = new NotificationMemoryRepository()
    const socket = new NotificationSocketFake()
    const useCase = new AccountNotificationMarkAsReadUseCase(
      socket,
      notifications,
      new DateFake(NOTIFICATION_NOW),
      new I18nService(),
    )
    const notification = await deliverOne(notifications, OTHER_ID)

    const result = await useCase.execute({
      _id: notification._id,
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'NOTIFICATION_NOT_FOUND',
    })
    expect(await notifications.detail(notification._id)).toMatchObject({
      read: false,
    })
    expect(socket.pushed).toEqual([])
  })

  it('answers 404 for a notification in the trash', async () => {
    const notifications = new NotificationMemoryRepository()
    const useCase = new AccountNotificationMarkAsReadUseCase(
      new NotificationSocketFake(),
      notifications,
      new DateFake(NOTIFICATION_NOW),
      new I18nService(),
    )
    const notification = await deliverOne(notifications, OWNER_ID)
    const owned = await notifications.findActiveOwned(
      notification._id,
      OWNER_ID,
    )
    owned?.sendToTrash(NOTIFICATION_NOW)
    if (owned) await notifications.save(owned)

    const result = await useCase.execute({
      _id: notification._id,
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'NOTIFICATION_NOT_FOUND',
    })
  })
})
