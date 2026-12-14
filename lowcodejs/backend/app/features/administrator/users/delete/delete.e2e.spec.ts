import { AREA_CAPABILITY } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import WorkspaceMemberMongoRepository from '#repositories/workspace-member/workspace-member.mongo.repository'
import type { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedSampleTable } from '#tests/table-seed-fixtures'
import { seedUser } from '#tests/user-seed-fixtures'

describe('E2E User Delete Controller', () => {
  beforeEach(() => resetSuite())

  describe('DELETE /users/:_id', () => {
    it('must permanently delete the user in the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const { user: target } = await seedUser({
        name: 'Target',
        email: 'target@x.com',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .delete(`/users/${target._id}`)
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
        .delete(`/users/${target._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_NOT_ARCHIVED')
      expect(
        await stores.users.collection().countDocuments({ _id: target._id }),
      ).toBe(1)
    })

    it('keeps the account when removing its memberships fails, and the retry finishes', async () => {
      const { cookies } = await createAuthenticatedUser()
      const { user: target } = await seedUser({
        name: 'Target',
        email: 'target-undo@x.com',
        trashed: true,
      })

      const failing = vi
        .spyOn(
          getInstanceByToken<WorkspaceMemberRepository>(
            WorkspaceMemberMongoRepository,
          ),
          'deleteOfUsers',
        )
        .mockRejectedValueOnce(new Error('deleteOfUsers failed on purpose'))
      const response = await supertest(kernel.server)
        .delete(`/users/${target._id}`)
        .set('Cookie', cookies)
      failing.mockRestore()

      expect(response.statusCode).toBe(500)
      expect(response.body.code).toBe('ADMINISTRATOR_USER_DELETE_ERROR')
      const restored = await stores.users
        .collection()
        .findOne({ _id: target._id })
      expect(restored?.email).toBe('target-undo@x.com')
      expect(restored?.trashed).toBe(true)

      // The retry finds the account in the trash and finishes the delete.
      const retried = await supertest(kernel.server)
        .delete(`/users/${target._id}`)
        .set('Cookie', cookies)
      expect(retried.statusCode).toBe(204)
      expect(
        await stores.users.collection().countDocuments({ _id: target._id }),
      ).toBe(0)
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).delete('/users/x')
      expect(response.statusCode).toBe(401)
    })

    /** `bulk-delete` already skipped the MASTER account; the singular did not. */
    it('whoever is not MASTER does not delete a MASTER account from the trash', async () => {
      const master = await createAuthenticatedUser()
      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DELETE',
        groupName: 'Gestor',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
      })
      await stores.users
        .collection()
        .updateOne(
          { _id: master.user._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .delete(`/users/${master.user._id}`)
        .set('Cookie', actor.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_DELETE_MASTER')
      expect(
        await stores.users
          .collection()
          .countDocuments({ _id: master.user._id }),
      ).toBe(1)
    })
  })
})

describe('E2E User Delete refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 409 CANNOT_DELETE_SELF and keeps the account', async () => {
    const { cookies, user } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete(`/users/${user._id}`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('CANNOT_DELETE_SELF')
    expect(
      await stores.users.collection().countDocuments({ _id: user._id }),
    ).toBe(1)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/users/nao-e-um-id')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 409 OWNER_OF_TABLES for the owner of an active table and keeps the account', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { user: owner } = await seedUser({
      name: 'Dono',
      email: 'dono@x.com',
      trashed: true,
    })
    await seedSampleTable(owner._id)

    const response = await supertest(kernel.server)
      .delete(`/users/${owner._id}`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('OWNER_OF_TABLES')
    expect(
      await stores.users.collection().countDocuments({ _id: owner._id }),
    ).toBe(1)
  })

  it('the deleted account vanishes: the detail answers 404 USER_NOT_FOUND', async () => {
    const { cookies } = await createAuthenticatedUser()
    const { user: target } = await seedUser({
      name: 'Target',
      email: 'target@x.com',
      trashed: true,
    })
    await supertest(kernel.server)
      .delete(`/users/${target._id}`)
      .set('Cookie', cookies)
      .expect(204)

    const response = await supertest(kernel.server)
      .get(`/users/${target._id}`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('USER_NOT_FOUND')
  })
})
