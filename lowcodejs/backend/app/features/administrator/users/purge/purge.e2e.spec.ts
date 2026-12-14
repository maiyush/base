import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedUser } from '#tests/user-seed-fixtures'

describe('E2E User Empty Trash Controller', () => {
  beforeEach(() => resetSuite())

  describe('DELETE /users/purge', () => {
    it('must empty the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      await seedUser({ trashed: true })

      const response = await supertest(kernel.server)
        .delete('/users/purge')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(1)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).delete('/users/purge')
      expect(response.statusCode).toBe(401)
    })
  })
})
