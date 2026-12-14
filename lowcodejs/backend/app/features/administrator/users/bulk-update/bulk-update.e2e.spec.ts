import { AREA_CAPABILITY, ROLE, USER_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  createUsersManager,
  installationGroup,
  seedUser,
} from '#tests/user-seed-fixtures'
import {
  createWorkspaceOnlyAccount,
  joinWorkspace,
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E User Bulk Update Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /users/bulk-update', () => {
    it('must change the status of several users and exclude the own one', async () => {
      const { cookies, user, permissions } = await createAuthenticatedUser()
      const { user: u1, group } = await seedUser({
        groupName: 'Customer',
        groupSlug: 'customer',
        groupPermissions: permissions,
        name: 'U1',
        email: 'u1@demo.com',
        password: 'hash',
        status: USER_STATUS.ACTIVE,
      })
      const u2 = await stores.users.create({
        name: 'U2',
        email: 'u2@demo.com',
        password: 'hash',
        status: USER_STATUS.ACTIVE,
        group: group._id,
      })

      const response = await supertest(kernel.server)
        .patch('/users/bulk-update')
        .set('Cookie', cookies)
        .send({
          ids: [u1._id.toString(), u2._id.toString(), user._id.toString()],
          status: USER_STATUS.INACTIVE,
        })

      expect(response.statusCode).toBe(200)
      // self (user) is excluded -> only 2 modified
      expect(response.body.modified).toBe(2)

      const u1After = await stores.users.collection().findOne({ _id: u1._id })
      expect(u1After?.status).toBe(USER_STATUS.INACTIVE)
    })

    // The singular has `CANNOT_TRASH_MASTER`; deactivating MASTER in bulk
    // brought down the super admin through the same door.
    it('excludes MASTER from the batch when the actor is not MASTER', async () => {
      const master = await createAuthenticatedUser()
      const actor = await createUsersManager()

      const response = await supertest(kernel.server)
        .patch('/users/bulk-update')
        .set('Cookie', actor.cookies)
        .send({
          ids: [master.user._id],
          status: USER_STATUS.INACTIVE,
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(0)

      const masterAfter = await stores.users
        .collection()
        .findOne({ _id: master.user._id })
      expect(masterAfter?.status).toBe(USER_STATUS.ACTIVE)
    })

    /**
     * The singular refuses touching a privileged account for whoever is not MASTER; the
     * batch only skipped MASTER, and a manager deactivated the administrators.
     */
    it('excludes ADMINISTRATOR from the batch when the actor is not MASTER', async () => {
      await createAuthenticatedUser()
      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DE_CONTAS_ADM',
        groupName: 'Gestor de contas',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
      })
      const adminGroup = await installationGroup(ROLE.ADMINISTRATOR)
      const admin = await stores.users.create({
        name: 'Admin',
        email: 'admin-lote@demo.com',
        password: 'hash',
        status: USER_STATUS.ACTIVE,
        group: String(adminGroup._id),
      })

      const response = await supertest(kernel.server)
        .patch('/users/bulk-update')
        .set('Cookie', actor.cookies)
        .send({ ids: [String(admin._id)], status: USER_STATUS.INACTIVE })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(0)
      const after = await stores.users.collection().findOne({ _id: admin._id })
      expect(after?.status).toBe(USER_STATUS.ACTIVE)
    })

    it('must reject an invalid status with 422', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/users/bulk-update')
        .set('Cookie', cookies)
        .send({ ids: ['507f1f77bcf86cd799439011'], status: 'BANANA' })

      expect(response.statusCode).toBe(422)
    })
  })
})

describe('E2E bulk status inside a workspace', () => {
  beforeEach(resetIsolationSuite)

  it('workspace admin does not deactivate a shared account', async () => {
    const { alpha, beta } = await makeIsolationPair()
    const bob = beta.member.user
    await joinWorkspace(alpha, bob._id)

    const response = await supertest(kernel.server)
      .patch('/users/bulk-update')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ ids: [bob._id], status: USER_STATUS.INACTIVE })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(0)
    const after = await orFail(
      stores.users.collection().findOne({ _id: bob._id }),
    )
    expect(after.status).toBe(USER_STATUS.ACTIVE)
  })
  it('workspace admin deactivates an account that only exists in the workspace', async () => {
    const { alpha } = await makeIsolationPair()
    const accountId = await createWorkspaceOnlyAccount(alpha)

    const response = await supertest(kernel.server)
      .patch('/users/bulk-update')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ ids: [accountId], status: USER_STATUS.INACTIVE })

    expect(response.statusCode).toBe(200)
    expect(response.body.modified).toBe(1)
  })
})

describe('E2E User Bulk Update refusals', () => {
  beforeEach(() => resetSuite())

  it('answers 403 FORBIDDEN without MANAGE_USERS and writes nothing', async () => {
    await createAuthenticatedUser()
    const { user: target } = await seedUser({
      email: 'alvo@x.com',
      status: USER_STATUS.ACTIVE,
    })
    const outsider = await createAuthenticatedUserInGroup({
      groupSlug: 'sem-acesso',
      groupName: 'Sem acesso',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .patch('/users/bulk-update')
      .set('Cookie', outsider.cookies)
      .send({ ids: [String(target._id)], status: USER_STATUS.INACTIVE })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    const stored = await stores.users.collection().findOne({ _id: target._id })
    expect(stored?.status).toBe(USER_STATUS.ACTIVE)
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/users/bulk-update')
      .set('Cookie', cookies)
      .send({ ids: [], status: USER_STATUS.INACTIVE })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('ids')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .patch('/users/bulk-update')
      .send({
        ids: ['507f1f77bcf86cd799439011'],
        status: USER_STATUS.INACTIVE,
      })

    expect(response.statusCode).toBe(401)
  })
})
