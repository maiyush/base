import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedNotification } from '#tests/notification-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Notification Paginated Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  describe('GET /notifications/paginated', () => {
    it('pages only the notifications of the user themselves', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })
      await seedNotification(user._id, 'Primeira')
      await seedNotification(user._id, 'Segunda')
      await seedNotification(user._id, 'Ja lida', true)
      await seedNotification(other.user._id, 'De outro usuario')

      const response = await supertest(kernel.server)
        .get('/notifications/paginated?page=1&perPage=10')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(3)
      expect(
        response.body.data.map((item: { title: string }) => item.title),
      ).not.toContain('De outro usuario')
    })

    it('respects perPage and returns the total of all', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      for (const title of ['A', 'B', 'C']) {
        await seedNotification(user._id, title)
      }

      const response = await supertest(kernel.server)
        .get('/notifications/paginated?page=1&perPage=2')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toHaveLength(2)
      expect(response.body.meta.total).toBe(3)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/notifications/paginated',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The notifications listing in the API suite (NOTIF-01): 20 per page by
 * default, newest first, unread filter, and an invalid query is
 * refused.
 */
describe('E2E Notification Paginated rules', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  it('20 by default, newest first, only unread and invalid query 422', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    for (const title of ['A', 'B', 'C']) {
      await seedNotification(user._id, title)
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    await seedNotification(user._id, 'Lida', true)
    const list = (query: Record<string, string | number>): supertest.Test =>
      supertest(kernel.server)
        .get('/notifications/paginated')
        .query(query)
        .set('Cookie', cookies)

    const page = await list({})
    const unread = await list({ unreadOnly: 'true' })
    const invalid = [
      await list({ perPage: 101 }),
      await list({ page: 0 }),
      await list({ unreadOnly: 'talvez' }),
    ]
    const dates: string[] = page.body.data.map(
      (item: { createdAt: string }) => item.createdAt,
    )

    expect(page.body.meta.perPage).toBe(20)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(unread.body.meta.total).toBe(3)
    expect(
      unread.body.data.every((item: { read: boolean }) => item.read === false),
    ).toBe(true)
    for (const response of invalid) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })
})
