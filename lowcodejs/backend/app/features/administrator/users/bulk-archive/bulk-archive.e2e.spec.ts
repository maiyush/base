import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { createUsersManager, seedUser } from '#tests/user-seed-fixtures'

describe('E2E User Bulk Trash Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /users/bulk-archive', () => {
    it('must send several users to the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { user: u1, group } = await seedUser()
      const u2 = await stores.users.create({
        name: 'B',
        email: 'b@x.com',
        password: 'p',
        group: group._id,
      })

      const response = await supertest(kernel.server)
        .patch('/users/bulk-archive')
        .set('Cookie', cookies)
        .send({ ids: [u1._id.toString(), u2._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(2)
    })

    // The singular route already refused (`CANNOT_TRASH_MASTER`); in bulk the ids went
    // straight to `updateMany` and brought down the super admin.
    it('excludes MASTER from the batch when the actor is not MASTER', async () => {
      const master = await createAuthenticatedUser()
      const actor = await createUsersManager()

      const { user: plain } = await seedUser({
        groupName: 'Comum',
        groupSlug: 'comum',
        name: 'Comum',
        email: 'comum@x.com',
      })

      const response = await supertest(kernel.server)
        .patch('/users/bulk-archive')
        .set('Cookie', actor.cookies)
        .send({ ids: [master.user._id, plain._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)

      const masterAfter = await stores.users
        .collection()
        .findOne({ _id: master.user._id })
      expect(masterAfter?.trashed).toBe(false)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .patch('/users/bulk-archive')
        .send({ ids: ['x'] })
      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E User Bulk Trash refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 403 FORBIDDEN without MANAGE_USERS and writes nothing', async () => {
    await createAuthenticatedUser()
    const target = (await seedUser({ email: 'alvo@x.com', trashed: false }))
      .user
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .patch('/users/bulk-archive')
      .set('Cookie', outsider.cookies)
      .send({ ids: [String(target._id)] })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(
      (await stores.users.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(false)
  })

  it('counts 0 for ids out of state or missing and touches nothing', async () => {
    const { cookies } = await createAuthenticatedUser()
    const target = (await seedUser({ email: 'alvo@x.com', trashed: true })).user

    const response = await supertest(kernel.server)
      .patch('/users/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [String(target._id), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    expect(
      (await stores.users.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(true)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 409 CANNOT_TRASH_SELF when the actor is in the batch and trashes nobody', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const other = (await seedUser({ email: 'outro@x.com' })).user

    const response = await supertest(kernel.server)
      .patch('/users/bulk-archive')
      .set('Cookie', cookies)
      .send({ ids: [String(other._id), user._id] })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('CANNOT_TRASH_SELF')
    expect(
      (await stores.users.collection().findOne({ _id: other._id }))?.trashed,
    ).toBe(false)
  })
})
