import { ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  createUsersManager,
  installationGroup,
  seedUser,
} from '#tests/user-seed-fixtures'

describe('E2E User Remove From Trash Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /users/:_id/unarchive', () => {
    it('must restore the user from the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { user: target } = await seedUser({
        name: 'Target',
        email: 'target@x.com',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
    })

    // An active account is a 409 of state; only a missing one is the 404.
    it('answers 409 USER_NOT_ARCHIVED for an account out of the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const { user: target } = await seedUser({
        name: 'Active',
        email: 'active@x.com',
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_NOT_ARCHIVED')
    })

    it('answers 404 USER_NOT_FOUND for an id that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch(`/users/${'0'.repeat(24)}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_NOT_FOUND')
    })

    it('the restored account can sign in again, but the session from before the trash stays dead', async () => {
      const master = await createAuthenticatedUser()
      const target = await createUsersManager()
      await supertest(kernel.server)
        .patch(`/users/${target.user._id}/archive`)
        .set('Cookie', master.cookies)
        .expect(204)

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}/unarchive`)
        .set('Cookie', master.cookies)

      expect(response.statusCode).toBe(204)
      const show = await supertest(kernel.server)
        .get(`/users/${target.user._id}`)
        .set('Cookie', master.cookies)
      expect(show.body.trashed).toBe(false)
      const old = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', target.cookies)
      expect(old.statusCode).toBe(401)
      const signIn = await supertest(kernel.server)
        .post('/authentication/sign-in')
        .send({ email: target.user.email, password: 'password123' })
      expect(signIn.statusCode).toBe(204)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).patch(
        '/users/x/unarchive',
      )
      expect(response.statusCode).toBe(401)
    })

    async function trashedAdministrator(): Promise<string> {
      const group = await installationGroup(ROLE.ADMINISTRATOR)
      const admin = await stores.users.create({
        name: 'Admin removido',
        email: 'admin-removido@x.com',
        password: 'p',
        group: group._id,
        trashed: true,
        trashedAt: new Date(),
      })
      return admin._id.toString()
    }

    // Trashing a privileged account is MASTER-only, and restoring it
    // ran no policy, so any MANAGE_USERS holder brought it back.
    it('refuses to restore a privileged account for a non-MASTER actor', async () => {
      const master = await createAuthenticatedUser()
      const manager = await createUsersManager()
      const adminId = await trashedAdministrator()

      const refused = await supertest(kernel.server)
        .patch(`/users/${adminId}/unarchive`)
        .set('Cookie', manager.cookies)
      expect(refused.statusCode).toBe(403)
      expect(refused.body.code).toBe('CANNOT_RESTORE_PRIVILEGED')
      const still = await stores.users.collection().findOne({ _id: adminId })
      expect(still?.trashed).toBe(true)

      const restored = await supertest(kernel.server)
        .patch(`/users/${adminId}/unarchive`)
        .set('Cookie', master.cookies)
      expect(restored.statusCode).toBe(204)
    })
  })
})

describe('E2E User Remove From Trash refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/nao-e-um-id/unarchive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
