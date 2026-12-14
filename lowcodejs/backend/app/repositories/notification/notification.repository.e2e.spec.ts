import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import type { Notification } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { stores } from '#tests/stores-fixtures'

import { NotificationMemoryRepository } from './notification.memory.repository'
import NotificationMongoRepository from './notification.mongo.repository'
import type { NotificationRepository } from './notification.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): NotificationRepository =>
    getInstanceByToken<NotificationRepository>(NotificationMongoRepository),
  memory: (): NotificationRepository => new NotificationMemoryRepository(),
} satisfies Record<string, () => NotificationRepository>

const ALICE = '64a000000000000000000001'
const BOB = '64a000000000000000000002'
const AT = new Date('2026-10-16T12:00:00Z')

describe.each(Object.entries(IMPLEMENTATIONS))(
  'NotificationRepository (%s)',
  (_name, make) => {
    let notifications: NotificationRepository

    beforeEach(async () => {
      await stores.notification.collection().deleteMany({})
      notifications = make()
    })

    async function deliverTo(
      recipients: string[],
      title = 'Aviso',
    ): Promise<Notification[]> {
      // Mongo stamps `createdAt` to the millisecond: the next delivery waits
      // for the next one, so the newest-first order is not a tie.
      await new Promise((resolve) => setTimeout(resolve, 2))
      return notifications.deliver({
        recipients,
        type: NOTIFICATION_TYPE.GENERIC,
        title,
      })
    }

    it('deliver writes one unread notification per recipient', async () => {
      const delivered = await deliverTo([ALICE, BOB])

      expect(delivered.map((item) => item.userId).sort()).toEqual([ALICE, BOB])
      for (const item of delivered)
        expect(await notifications.detail(item._id)).toMatchObject({
          userId: item.userId,
          title: 'Aviso',
          body: null,
          action: null,
          source: null,
          actorUserId: null,
          read: false,
          readAt: null,
          trashed: false,
        })
    })

    it('deliver with no recipient writes nothing', async () => {
      expect(await deliverTo([])).toEqual([])
      expect(
        await notifications.countOwned({ userId: ALICE, unreadOnly: false }),
      ).toBe(0)
    })

    it('findActiveOwned answers null to another user and to the trash', async () => {
      const [item] = await deliverTo([ALICE])
      if (!item) throw new Error('not delivered')

      expect(await notifications.findActiveOwned(item._id, BOB)).toBeNull()

      const owned = await notifications.findActiveOwned(item._id, ALICE)
      expect(owned?.snapshot()).toMatchObject({ userId: ALICE, read: false })

      owned?.sendToTrash(AT)
      if (owned) await notifications.save(owned)

      expect(await notifications.findActiveOwned(item._id, ALICE)).toBeNull()
      expect(await notifications.detail(item._id)).toMatchObject({
        trashed: true,
        trashedAt: AT,
      })
    })

    it('save writes the read state', async () => {
      const [item] = await deliverTo([ALICE])
      if (!item) throw new Error('not delivered')
      const owned = await notifications.findActiveOwned(item._id, ALICE)
      owned?.markAsRead(AT)

      if (owned) await notifications.save(owned)

      expect(await notifications.detail(item._id)).toMatchObject({
        read: true,
        readAt: AT,
      })
    })

    it("markAllAsRead reads only the user's live unread ones", async () => {
      await deliverTo([ALICE, BOB])
      await deliverTo([ALICE])

      expect(await notifications.markAllAsRead(ALICE, AT)).toBe(2)
      expect(
        await notifications.countOwned({ userId: ALICE, unreadOnly: true }),
      ).toBe(0)
      expect(
        await notifications.countOwned({ userId: BOB, unreadOnly: true }),
      ).toBe(1)
    })

    it('pageOwned lists the most recent first, filtered and paged', async () => {
      await deliverTo([ALICE], 'primeira')
      await deliverTo([ALICE], 'segunda')
      const [third] = await deliverTo([ALICE], 'terceira')
      await deliverTo([BOB], 'de outro')
      if (third) {
        const owned = await notifications.findActiveOwned(third._id, ALICE)
        owned?.markAsRead(AT)
        if (owned) await notifications.save(owned)
      }

      const all = await notifications.pageOwned({
        userId: ALICE,
        unreadOnly: false,
        skip: 0,
        limit: 10,
      })
      expect(all.map((item) => item.title)).toEqual([
        'terceira',
        'segunda',
        'primeira',
      ])

      const unread = await notifications.pageOwned({
        userId: ALICE,
        unreadOnly: true,
        skip: 1,
        limit: 1,
      })
      expect(unread.map((item) => item.title)).toEqual(['primeira'])
      expect(
        await notifications.countOwned({ userId: ALICE, unreadOnly: true }),
      ).toBe(2)
    })
  },
)
