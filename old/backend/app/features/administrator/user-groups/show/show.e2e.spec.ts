import { AREA_CAPABILITY, ROLE } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedPair,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { installationGroup, seedUserGroup } from '#tests/user-seed-fixtures'
import { resetIsolationSuite } from '#tests/workspace-isolation-fixtures'

describe('E2E UserGroup Show Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /user-group/:_id', () => {
    it('must return the group successfully', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const group = await seedUserGroup({
        name: 'Owner',
        slug: 'owner',
        permissions,
      })

      const response = await supertest(kernel.server)
        .get(`/user-group/${group?._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body._id).toBe(group?._id.toString())
      expect(response.body.name).toBe('Owner')
      expect(response.body.trashed).toBe(false)
    })

    it('must open a group in the trash with trashed in the response', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const group = await seedUserGroup({
        name: 'Owner',
        slug: 'owner',
        permissions,
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .get(`/user-group/${group?._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(true)
      expect(response.body.trashedAt).toBeDefined()
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        `/user-group/${new ObjectId().toString()}`,
      )

      expect(response.statusCode).toBe(401)
    })

    it('answers 404 USER_GROUP_NOT_FOUND for an id that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get(`/user-group/${new ObjectId().toString()}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body).toEqual({
        message: 'Grupo de usuários não encontrado',
        status: 404,
        code: 'USER_GROUP_NOT_FOUND',
      })
    })

    // The list hides MASTER from whoever is not MASTER; the detail answers
    // the same 404 as a missing group, so the id is no oracle either.
    it('hides the MASTER group from a non-MASTER manager with the missing-group 404', async () => {
      await createAuthenticatedUser()
      const master = await installationGroup(ROLE.MASTER)
      const manager = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DE_GRUPOS',
        groupName: 'Gestor de grupos',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USER_GROUPS],
      })

      const hidden = await supertest(kernel.server)
        .get(`/user-group/${master._id.toString()}`)
        .set('Cookie', manager.cookies)
      const missing = await supertest(kernel.server)
        .get(`/user-group/${new ObjectId().toString()}`)
        .set('Cookie', manager.cookies)

      expect(hidden.statusCode).toBe(404)
      expect(hidden.body).toEqual(missing.body)
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/user-group/abc')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('returns the encompassed groups of the group', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const base = await seedUserGroup({ name: 'Base', permissions })
      const parent = await stores.userGroups.create({
        name: 'Pai',
        slug: 'pai',
        permissions,
        encompasses: [base._id],
      })

      const response = await supertest(kernel.server)
        .get(`/user-group/${parent._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.encompasses.map(String)).toEqual([base._id])
    })
  })
})

describe('E2E UserGroup Show isolation between workspaces', () => {
  beforeEach(resetIsolationSuite)

  it('answers a group of another workspace with the missing-group 404', async () => {
    const { alpha, beta } = await createIsolatedPair('grupos', [
      AREA_CAPABILITY.MANAGE_USER_GROUPS,
    ])
    const foreign = await TenantScope.runWithWorkspaceScope(
      beta.workspace,
      () =>
        stores.userGroups.create({
          name: 'Grupo do beta',
          slug: 'grupo-do-beta',
          permissions: [],
        }),
    )

    const fromAlpha = await supertest(kernel.server)
      .get(`/user-group/${foreign._id.toString()}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    const missing = await supertest(kernel.server)
      .get(`/user-group/${new ObjectId().toString()}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(fromAlpha.statusCode).toBe(404)
    expect(fromAlpha.body).toEqual(missing.body)
  })
})
