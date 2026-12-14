import { ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  createUsersManager,
  installationGroup,
  seedUser,
} from '#tests/user-seed-fixtures'

describe('E2E User Bulk Restore Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /users/bulk-unarchive', () => {
    it('must restore several users from the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { user: u } = await seedUser({ trashed: true })

      const response = await supertest(kernel.server)
        .patch('/users/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [u._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .patch('/users/bulk-unarchive')
        .send({ ids: ['x'] })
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

    // The bulk restore ran no policy either.
    it('leaves a privileged account out of the batch for a non-MASTER actor', async () => {
      await createAuthenticatedUser()
      const manager = await createUsersManager()
      const adminId = await trashedAdministrator()
      const { user: plain } = await seedUser({
        groupName: 'Comum',
        groupSlug: 'comum',
        name: 'Comum',
        email: 'comum@x.com',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .patch('/users/bulk-unarchive')
        .set('Cookie', manager.cookies)
        .send({ ids: [adminId, plain._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)
      const admin = await stores.users.collection().findOne({ _id: adminId })
      expect(admin?.trashed).toBe(true)
    })
  })
})

describe('E2E User Bulk Restore refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 403 FORBIDDEN without MANAGE_USERS and writes nothing', async () => {
    await createAuthenticatedUser()
    const target = (await seedUser({ email: 'alvo@x.com', trashed: true })).user
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .patch('/users/bulk-unarchive')
      .set('Cookie', outsider.cookies)
      .send({ ids: [String(target._id)] })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(
      (await stores.users.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(true)
  })

  it('counts 0 for ids out of state or missing and touches nothing', async () => {
    const { cookies } = await createAuthenticatedUser()
    const target = (await seedUser({ email: 'alvo@x.com', trashed: false }))
      .user

    const response = await supertest(kernel.server)
      .patch('/users/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [String(target._id), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    expect(
      (await stores.users.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
