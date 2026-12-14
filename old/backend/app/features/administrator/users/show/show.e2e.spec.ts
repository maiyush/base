import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { seedUser } from '#tests/user-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E User Show Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /users/:_id', () => {
    it('must return the user successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get(`/users/${user._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body._id).toBe(user._id)
      expect(response.body.email).toBe(user.email)
      expect(response.body.password).toBeUndefined()
      expect(response.body.trashed).toBe(false)
    })

    it('must open a user in the trash with trashed in the response', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()

      const { user: target } = await seedUser({
        groupName: 'Customer',
        groupSlug: 'customer',
        groupPermissions: permissions,
        name: 'Target',
        email: 'target@x.com',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .get(`/users/${target._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(true)
      expect(response.body.trashedAt).toBeDefined()
    })

    it('answers 404 USER_NOT_FOUND for an id that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get(`/users/${new ObjectId().toString()}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_NOT_FOUND')
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/users/abc')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('an account of the other environment answers 404 on read and is not changeable', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const show = await supertest(kernel.server)
      .get(`/users/${beta.member.user._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(show.statusCode).toBe(404)

    const update = await supertest(kernel.server)
      .patch(`/users/${beta.member.user._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Renomeado por Alpha' })

    expect(update.statusCode).toBe(404)

    const untouched = await orFail(
      stores.users.collection().findOne({
        _id: beta.member.user._id,
      }),
    )
    expect(untouched.name).toBe(beta.member.user.name)
  })
})
