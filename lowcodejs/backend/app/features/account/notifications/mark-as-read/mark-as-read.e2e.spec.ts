import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedNotification } from '#tests/notification-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Notification Mark As Read Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  describe('PATCH /notifications/:_id/read', () => {
    it('marks the notification as read', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const notification = await seedNotification(user._id, 'Primeira')

      const response = await supertest(kernel.server)
        .patch(`/notifications/${notification._id}/read`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.read).toBe(true)
      expect(response.body.readAt).toBeTruthy()
      const stored = await stores.notification
        .collection()
        .findOne({ _id: notification._id })
      expect(stored?.read).toBe(true)
    })

    it('404 NOTIFICATION_NOT_FOUND for a notification of another user', async () => {
      const { cookies } = await createAuthenticatedUser()
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })
      const alien = await seedNotification(other.user._id, 'De outro usuario')

      const response = await supertest(kernel.server)
        .patch(`/notifications/${alien._id}/read`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('NOTIFICATION_NOT_FOUND')
      const stored = await stores.notification
        .collection()
        .findOne({ _id: alien._id })
      expect(stored?.read).toBe(false)
    })

    it('answers a missing id with the same 404 body as a foreign one', async () => {
      const { cookies } = await createAuthenticatedUser()
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })
      const alien = await seedNotification(other.user._id, 'De outro usuario')

      const foreign = await supertest(kernel.server)
        .patch(`/notifications/${alien._id}/read`)
        .set('Cookie', cookies)
      const missing = await supertest(kernel.server)
        .patch('/notifications/507f1f77bcf86cd799439011/read')
        .set('Cookie', cookies)

      expect(missing.statusCode).toBe(404)
      expect(missing.body).toEqual(foreign.body)
    })

    it('answers 404 for a notification already in the trash and keeps it unread', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const notification = await seedNotification(user._id, 'Apagada')
      await stores.notification
        .collection()
        .updateOne(
          { _id: notification._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .patch(`/notifications/${notification._id}/read`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('NOTIFICATION_NOT_FOUND')
      const stored = await stores.notification
        .collection()
        .findOne({ _id: notification._id })
      expect(stored?.read).toBe(false)
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/notifications/nao-e-um-id/read')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('_id')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).patch(
        '/notifications/507f1f77bcf86cd799439011/read',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * Read again in the API suite (NOTIF-01): the second read rewrites
 * `readAt` and does not change the count.
 */
describe('E2E Notification Mark As Read twice', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  it('the second read rewrites readAt and does not change the count', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const target = await seedNotification(user._id, 'Alvo')
    await seedNotification(user._id, 'Outra')
    const read = (): supertest.Test =>
      supertest(kernel.server)
        .patch(`/notifications/${target._id}/read`)
        .set('Cookie', cookies)
    const count = async (): Promise<number> => {
      const response = await supertest(kernel.server)
        .get('/notifications/unread-count')
        .set('Cookie', cookies)
      return Number(response.body.count)
    }

    const first = await read()
    const afterFirst = await count()
    await new Promise((resolve) => setTimeout(resolve, 20))
    const second = await read()

    expect(first.body).toMatchObject({ _id: String(target._id), read: true })
    expect(second.body.readAt >= first.body.readAt).toBe(true)
    expect(await count()).toBe(afterFirst)
  })
})
