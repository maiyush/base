import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { createUsersManager, seedUser } from '#tests/user-seed-fixtures'

describe('E2E User Bulk Delete Controller', () => {
  beforeEach(() => resetSuite())

  describe('DELETE /users/bulk-delete', () => {
    it('must permanently delete users in the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { user: u } = await seedUser({ trashed: true })

      const response = await supertest(kernel.server)
        .delete('/users/bulk-delete')
        .set('Cookie', cookies)
        .send({ ids: [u._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(1)
    })

    // The predicate existed, but only looked at a table link: the MASTER in the
    // trash was permanently deleted by whoever has `MANAGE_USERS`.
    it('excludes MASTER from the batch when the actor is not MASTER', async () => {
      const master = await createAuthenticatedUser()
      const actor = await createUsersManager()

      await stores.users
        .collection()
        .updateOne(
          { _id: master.user._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .delete('/users/bulk-delete')
        .set('Cookie', actor.cookies)
        .send({ ids: [master.user._id] })

      expect(response.statusCode).toBe(200)
      expect(response.body.deleted).toBe(0)

      const masterAfter = await stores.users
        .collection()
        .findOne({ _id: master.user._id })
      expect(masterAfter).not.toBeNull()
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .delete('/users/bulk-delete')
        .send({ ids: ['x'] })
      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E User Bulk Delete refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 403 FORBIDDEN without MANAGE_USERS and writes nothing', async () => {
    await createAuthenticatedUser()
    const target = (await seedUser({ email: 'alvo@x.com', trashed: true })).user
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .delete('/users/bulk-delete')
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
      .delete('/users/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: [String(target._id), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.deleted).toBe(0)
    expect(
      (await stores.users.collection().findOne({ _id: target._id }))?.trashed,
    ).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/users/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/users/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 409 CANNOT_DELETE_SELF when the actor is in the batch', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/users/bulk-delete')
      .set('Cookie', cookies)
      .send({ ids: [user._id] })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('CANNOT_DELETE_SELF')
    expect(
      await stores.users.collection().countDocuments({ _id: user._id }),
    ).toBe(1)
  })
})
