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

import AccountNotificationMarkAllAsReadUseCase from './mark-all-as-read.use-case'

describe('notifications > mark-all-as-read', () => {
  it('reads every unread notification of the owner, and only theirs', async () => {
    const notifications = new NotificationMemoryRepository()
    const socket = new NotificationSocketFake()
    const useCase = new AccountNotificationMarkAllAsReadUseCase(
      socket,
      notifications,
      new DateFake(NOTIFICATION_NOW),
      new I18nService(),
    )
    const first = await deliverOne(notifications, OWNER_ID)
    const second = await deliverOne(notifications, OWNER_ID)
    const alien = await deliverOne(notifications, OTHER_ID)

    const result = await useCase.execute({ actor: actorOf(OWNER_ID) })

    expect(result.value).toEqual({ updated: 2 })
    for (const mine of [first, second])
      expect(await notifications.detail(mine._id)).toMatchObject({
        read: true,
        readAt: NOTIFICATION_NOW,
      })
    expect(await notifications.detail(alien._id)).toMatchObject({ read: false })
    expect(socket.pushed).toEqual([
      {
        userId: OWNER_ID,
        event: NOTIFICATION_EVENT.READ_ALL,
        payload: { userId: OWNER_ID },
      },
    ])
  })

  it('answers zero and still tells the owner when nothing is unread', async () => {
    const notifications = new NotificationMemoryRepository()
    const socket = new NotificationSocketFake()
    const useCase = new AccountNotificationMarkAllAsReadUseCase(
      socket,
      notifications,
      new DateFake(NOTIFICATION_NOW),
      new I18nService(),
    )

    const result = await useCase.execute({ actor: actorOf(OWNER_ID) })

    expect(result.value).toEqual({ updated: 0 })
    expect(socket.pushed).toHaveLength(1)
  })
})
