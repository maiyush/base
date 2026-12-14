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

import AccountNotificationPaginateUseCase from './paginate.use-case'

async function seed(
  notifications: NotificationMemoryRepository,
): Promise<void> {
  await deliverOne(notifications, OWNER_ID, 'primeira')
  const second = await deliverOne(notifications, OWNER_ID, 'segunda')
  await deliverOne(notifications, OWNER_ID, 'terceira')
  await deliverOne(notifications, OTHER_ID, 'de outro')
  const read = await notifications.findActiveOwned(second._id, OWNER_ID)
  read?.markAsRead(NOTIFICATION_NOW)
  if (read) await notifications.save(read)
}

describe('notifications > paginated', () => {
  it("pages the owner's notifications, the most recent first", async () => {
    const notifications = new NotificationMemoryRepository()
    await seed(notifications)

    const result = await new AccountNotificationPaginateUseCase(
      notifications,
      new I18nService(),
    ).execute({ actor: actorOf(OWNER_ID), page: 1, perPage: 2 })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((item) => item.title)).toEqual([
      'terceira',
      'segunda',
    ])
    expect(result.value.meta).toEqual({
      total: 3,
      perPage: 2,
      page: 1,
      lastPage: 2,
      firstPage: 1,
    })
  })

  it('with unreadOnly leaves the read ones out', async () => {
    const notifications = new NotificationMemoryRepository()
    await seed(notifications)

    const result = await new AccountNotificationPaginateUseCase(
      notifications,
      new I18nService(),
    ).execute({
      actor: actorOf(OWNER_ID),
      page: 1,
      perPage: 10,
      unreadOnly: true,
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((item) => item.title)).toEqual([
      'terceira',
      'primeira',
    ])
    expect(result.value.meta.total).toBe(2)
  })

  it('an empty list has first page 0', async () => {
    const result = await new AccountNotificationPaginateUseCase(
      new NotificationMemoryRepository(),
      new I18nService(),
    ).execute({ actor: actorOf(OWNER_ID), page: 1, perPage: 20 })

    expect(result.value).toEqual({
      data: [],
      meta: { total: 0, perPage: 20, page: 1, lastPage: 1, firstPage: 0 },
    })
  })
})
