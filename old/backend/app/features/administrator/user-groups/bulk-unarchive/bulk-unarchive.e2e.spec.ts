import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserGroup } from '#tests/user-seed-fixtures'

describe('E2E UserGroup Bulk Restore Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /user-group/bulk-unarchive', () => {
    it('must restore several groups', async () => {
      const { cookies } = await createAuthenticatedUser()

      const g = await seedUserGroup({ trashed: true })

      const response = await supertest(kernel.server)
        .patch('/user-group/bulk-unarchive')
        .set('Cookie', cookies)
        .send({ ids: [g._id.toString()] })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server)
        .patch('/user-group/bulk-unarchive')
        .send({ ids: ['x'] })
      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E UserGroup Bulk Restore refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 403 FORBIDDEN without MANAGE_USER_GROUPS and writes nothing', async () => {
    await createAuthenticatedUser()
    const target = await seedUserGroup({ trashed: true })
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .patch('/user-group/bulk-unarchive')
      .set('Cookie', outsider.cookies)
      .send({ ids: [String(target._id)] })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(
      (await stores.userGroups.collection().findOne({ _id: target._id }))
        ?.trashed,
    ).toBe(true)
  })

  it('counts 0 for ids out of state or missing and touches nothing', async () => {
    const { cookies } = await createAuthenticatedUser()
    const target = await seedUserGroup({ trashed: false })

    const response = await supertest(kernel.server)
      .patch('/user-group/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [String(target._id), '507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    expect(
      (await stores.userGroups.collection().findOne({ _id: target._id }))
        ?.trashed,
    ).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/user-group/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/user-group/bulk-unarchive')
      .set('Cookie', cookies)
      .send({ ids: ['nao-e-um-id'] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
