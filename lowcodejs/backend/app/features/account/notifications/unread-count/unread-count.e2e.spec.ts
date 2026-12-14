import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedNotification } from '#tests/notification-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Notification Unread Count Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.notification)
  })

  describe('GET /notifications/unread-count', () => {
    it('counts only the unread ones of the user themselves', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })
      await seedNotification(user._id, 'Primeira')
      await seedNotification(user._id, 'Segunda')
      await seedNotification(user._id, 'Ja lida', true)
      await seedNotification(other.user._id, 'De outro usuario')

      const response = await supertest(kernel.server)
        .get('/notifications/unread-count')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.count).toBe(2)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/notifications/unread-count',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})
