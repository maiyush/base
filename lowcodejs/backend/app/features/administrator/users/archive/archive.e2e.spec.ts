import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { createUsersManager, seedUser } from '#tests/user-seed-fixtures'
import {
  createWorkspaceOnlyAccount,
  joinWorkspace,
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E User Send To Trash Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /users/:_id/archive', () => {
    it('must send the user to the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { user: target } = await seedUser({
        name: 'Target',
        email: 'target@x.com',
        password: 'pwd',
      })

      const response = await supertest(kernel.server)
        .patch(`/users/${target._id}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).patch(
        '/users/some-id/archive',
      )
      expect(response.statusCode).toBe(401)
    })

    it('answers 403 CANNOT_TRASH_MASTER to a non-MASTER manager and keeps the MASTER active', async () => {
      const master = await createAuthenticatedUser()
      const manager = await createUsersManager()

      const response = await supertest(kernel.server)
        .patch(`/users/${master.user._id}/archive`)
        .set('Cookie', manager.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_TRASH_MASTER')
      const kept = await stores.users
        .collection()
        .findOne({ _id: master.user._id })
      expect(kept?.trashed).toBe(false)
    })

    it('the account in the trash loses the session and leaves the regular listing', async () => {
      const master = await createAuthenticatedUser()
      const target = await createUsersManager({ email: 'lixo@example.com' })

      const response = await supertest(kernel.server)
        .patch(`/users/${target.user._id}/archive`)
        .set('Cookie', master.cookies)

      expect(response.statusCode).toBe(204)
      const profile = await supertest(kernel.server)
        .get('/profile')
        .set('Cookie', target.cookies)
      expect(profile.statusCode).toBe(401)
      const list = await supertest(kernel.server)
        .get('/users/paginated')
        .query({ search: 'lixo@example.com' })
        .set('Cookie', master.cookies)
      expect(list.body.meta.total).toBe(0)
      const trash = await supertest(kernel.server)
        .get('/users/paginated')
        .query({ search: 'lixo@example.com', trashed: true })
        .set('Cookie', master.cookies)
      expect(trash.body.meta.total).toBe(1)
    })
  })
})

/**
 * A trashed account cannot sign in anywhere, so a workspace admin
 * trashing a member that also works in another workspace locked it out of
 * every workspace.
 */
describe('E2E trashing an account inside a workspace', () => {
  beforeEach(resetIsolationSuite)

  it('workspace admin cannot trash an account that is also in another workspace', async () => {
    const { alpha, beta } = await makeIsolationPair()
    await joinWorkspace(alpha, beta.member.user._id)

    const response = await supertest(kernel.server)
      .patch(`/users/${beta.member.user._id}/archive`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('ACCOUNT_REMOVAL_INSTALLATION_ONLY')
    const after = await stores.users
      .collection()
      .findOne({ _id: beta.member.user._id })
    expect(after?.trashed).toBe(false)
  })

  it('workspace admin still trashes an account that only exists in the workspace', async () => {
    const { alpha } = await makeIsolationPair()
    const accountId = await createWorkspaceOnlyAccount(alpha)

    const response = await supertest(kernel.server)
      .patch(`/users/${accountId}/archive`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(204)
  })
})

describe('E2E User Send To Trash refusals', () => {
  beforeEach(() => resetSuite())

  it('answers a second archive with 409 USER_ALREADY_ARCHIVED and keeps the first date', async () => {
    const { cookies } = await createAuthenticatedUser()
    const trashedAt = new Date('2026-01-01T00:00:00.000Z')
    const { user: target } = await seedUser({
      email: 'na-lixeira@x.com',
      trashed: true,
    })
    await stores.users
      .collection()
      .updateOne({ _id: target._id }, { $set: { trashedAt } })

    const response = await supertest(kernel.server)
      .patch(`/users/${target._id}/archive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('USER_ALREADY_ARCHIVED')
    const stored = await stores.users.collection().findOne({ _id: target._id })
    expect(stored?.trashedAt).toEqual(trashedAt)
  })

  it('answers 409 CANNOT_TRASH_SELF and keeps the account active', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch(`/users/${user._id}/archive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('CANNOT_TRASH_SELF')
    const stored = await stores.users.collection().findOne({ _id: user._id })
    expect(stored?.trashed).toBe(false)
  })

  it('answers 404 USER_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/507f1f77bcf86cd799439011/archive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('USER_NOT_FOUND')
  })

  it('answers 403 to whom lacks MANAGE_USERS and keeps the account active', async () => {
    await createAuthenticatedUser()
    const outsider = await createOutsider()
    const { user: target } = await seedUser({ email: 'alvo@x.com' })

    const response = await supertest(kernel.server)
      .patch(`/users/${target._id}/archive`)
      .set('Cookie', outsider.cookies)

    expect(response.statusCode).toBe(403)
    const stored = await stores.users.collection().findOne({ _id: target._id })
    expect(stored?.trashed).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/nao-e-um-id/archive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
