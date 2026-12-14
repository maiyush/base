import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedNotification } from '#tests/notification-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Notification Delete Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  describe('DELETE /notifications/:_id', () => {
    it('deletes the notification of the user themselves', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const notification = await seedNotification(user._id, 'Primeira')

      const response = await supertest(kernel.server)
        .delete(`/notifications/${notification._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.ok).toBe(true)
      // Soft delete: the document stays, marked, and vanishes from the listing.
      const stored = await stores.notification
        .collection()
        .findOne({ _id: notification._id })
      expect(stored?.trashed).toBe(true)
      const listed = await supertest(kernel.server)
        .get('/notifications/paginated?page=1&perPage=10')
        .set('Cookie', cookies)
      expect(listed.body.meta.total).toBe(0)
    })

    it('404 NOTIFICATION_NOT_FOUND for an already deleted notification', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const notification = await seedNotification(user._id, 'Primeira')
      await supertest(kernel.server)
        .delete(`/notifications/${notification._id}`)
        .set('Cookie', cookies)

      const response = await supertest(kernel.server)
        .delete(`/notifications/${notification._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('NOTIFICATION_NOT_FOUND')
    })

    it('404 NOTIFICATION_NOT_FOUND for a notification of another user', async () => {
      const { cookies } = await createAuthenticatedUser()
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })
      const alien = await seedNotification(other.user._id, 'De outro usuario')

      const response = await supertest(kernel.server)
        .delete(`/notifications/${alien._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(
        await stores.notification
          .collection()
          .countDocuments({ _id: alien._id }),
      ).toBe(1)
      const stored = await stores.notification
        .collection()
        .findOne({ _id: alien._id })
      expect(stored?.trashed).toBe(false)

      const missing = await supertest(kernel.server)
        .delete('/notifications/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)
      expect(missing.statusCode).toBe(404)
      expect(missing.body).toEqual(response.body)
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .delete('/notifications/nao-e-um-id')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('_id')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).delete(
        '/notifications/507f1f77bcf86cd799439011',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * Delete notification in the API suite (NOTIF-01): answers ok, disappears from the list and
 * can no longer be read.
 */
describe('E2E Notification Delete response', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  it('answers ok, disappears from the list and can no longer be read', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const target = await seedNotification(user._id, 'Apagar')

    const removed = await supertest(kernel.server)
      .delete(`/notifications/${target._id}`)
      .set('Cookie', cookies)
    const read = await supertest(kernel.server)
      .patch(`/notifications/${target._id}/read`)
      .set('Cookie', cookies)
    const listed = await supertest(kernel.server)
      .get('/notifications/paginated')
      .query({ perPage: 100 })
      .set('Cookie', cookies)

    expect(removed.body).toEqual({ ok: true })
    expect(read.statusCode).toBe(404)
    expect(read.body.code).toBe('NOTIFICATION_NOT_FOUND')
    expect(
      listed.body.data.map((item: { _id: string }) => item._id),
    ).not.toContain(String(target._id))
  })
})
