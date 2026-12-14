import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedNotification } from '#tests/notification-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Notification Mark All As Read Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  describe('PATCH /notifications/read-all', () => {
    it('marks all of the user themselves and does not touch those of another', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })
      await seedNotification(user._id, 'Primeira')
      await seedNotification(user._id, 'Ja lida', true)
      const alien = await seedNotification(other.user._id, 'De outro usuario')

      const response = await supertest(kernel.server)
        .patch('/notifications/read-all')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.updated).toBe(1)
      expect(
        await stores.notification
          .collection()
          .countDocuments({ userId: user._id, read: false }),
      ).toBe(0)
      const stored = await stores.notification
        .collection()
        .findOne({ _id: alien._id })
      expect(stored?.read).toBe(false)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).patch(
        '/notifications/read-all',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * Read all in the API suite (NOTIF-01): counts what it marked, and the second time
 * counts zero.
 */
describe('E2E Notification Mark All As Read counts', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  it('counts what it marked and the second time zero', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedNotification(user._id, 'A')
    await seedNotification(user._id, 'B')
    const readAll = (): supertest.Test =>
      supertest(kernel.server)
        .patch('/notifications/read-all')
        .set('Cookie', cookies)

    const first = await readAll()
    const second = await readAll()

    expect(first.body.updated).toBe(2)
    expect(second.body).toEqual({ updated: 0 })
  })
})
