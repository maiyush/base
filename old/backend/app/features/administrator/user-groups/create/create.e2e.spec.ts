import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  installationGroup,
  permissionBySlug,
  seedUserGroup,
} from '#tests/user-seed-fixtures'

describe('E2E UserGroup Create Controller', () => {
  beforeEach(() => resetSuite())

  describe('POST /user-group', () => {
    it('must create the group successfully', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({
          name: 'Administradores',
          description: 'Grupo de administradores',
          permissions,
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.name).toBe('Administradores')
      expect(response.body.slug).toBe('administradores')
    })

    // The patch ceiling could be bypassed in one step: the group was born already with the
    // capability, and nothing had been "added" afterwards.
    it('must refuse to create a group with a permission the actor does not have', async () => {
      await createAuthenticatedUser()
      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DE_GRUPOS',
        groupName: 'Gestor de grupos',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USER_GROUPS],
      })

      const manageSettings = await permissionBySlug(
        AREA_CAPABILITY.MANAGE_SETTINGS,
      )

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', actor.cookies)
        .send({
          name: 'Escada',
          description: null,
          permissions: [manageSettings._id.toString()],
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_GRANT_UNHELD_PERMISSION')
    })

    /**
     * The guard only looked at the direct permissions. Encompassing a stronger custom
     * group inherits its closure, and the new group delivered MANAGE_SETTINGS without
     * listing it.
     */
    it('must refuse to encompass a group with a capability the actor does not have', async () => {
      await createAuthenticatedUser()
      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_ENGLOBA',
        groupName: 'Gestor que engloba',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USER_GROUPS],
      })
      const manageSettings = await permissionBySlug(
        AREA_CAPABILITY.MANAGE_SETTINGS,
      )
      const manageGroups = await permissionBySlug(
        AREA_CAPABILITY.MANAGE_USER_GROUPS,
      )
      const forte = await TenantScope.runInInstallationScope(() =>
        stores.userGroups.create({
          name: 'Forte',
          slug: 'forte',
          permissions: [String(manageSettings._id)],
        }),
      )

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', actor.cookies)
        .send({
          name: 'Escada indireta',
          description: null,
          permissions: [String(manageGroups._id)],
          encompasses: [String(forte._id)],
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_GRANT_UNHELD_PERMISSION')
    })

    it('must refuse to encompass a system group with 422 on the field', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const registered = await installationGroup('REGISTERED')

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({
          name: 'Engloba sistema',
          description: null,
          permissions,
          encompasses: [String(registered._id)],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors.encompasses).toContain(
        'Um grupo não pode englobar o grupo de sistema',
      )
    })

    it('quando duas requisicoes simultaneas criam o mesmo grupo, so uma cria e a outra recebe 409', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/user-group')
          .set('Cookie', cookies)
          .send({ name: 'Corrida', description: null, permissions })

      const responses = await Promise.all(Array.from({ length: 6 }, send))

      expect(responses.map((r) => r.statusCode).sort()).toEqual([
        201, 409, 409, 409, 409, 409,
      ])
      expect(
        await stores.userGroups
          .collection()
          .countDocuments({ slug: 'corrida' }),
      ).toBe(1)
    })

    // Uniqueness also counts the trash: restoring that group would duplicate
    // the slug.
    it('answers 409 GROUP_EXISTS for a slug held by a trashed group and writes nothing', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      await seedUserGroup({
        name: 'Administradores',
        slug: 'administradores',
        trashed: true,
      })
      const before = await stores.userGroups.collection().countDocuments({})

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({ name: 'Administradores', description: null, permissions })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('GROUP_EXISTS')
      expect(response.body.errors).toHaveProperty('name')
      expect(await stores.userGroups.collection().countDocuments({})).toBe(
        before,
      )
    })

    it('answers 403 SYSTEM_GROUP_PROTECTED for a reserved name and writes nothing', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const before = await stores.userGroups.collection().countDocuments({})

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({ name: 'Master', description: null, permissions })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('SYSTEM_GROUP_PROTECTED')
      expect(await stores.userGroups.collection().countDocuments({})).toBe(
        before,
      )
    })

    it('answers 422 VALIDATION_ERROR without permissions and writes nothing', async () => {
      const { cookies } = await createAuthenticatedUser()
      const before = await stores.userGroups.collection().countDocuments({})

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({ name: 'Sem permissao', permissions: [] })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('permissions')
      expect(await stores.userGroups.collection().countDocuments({})).toBe(
        before,
      )
    })

    it('answers 403 to whom lacks MANAGE_USER_GROUPS and writes nothing', async () => {
      const { permissions } = await createAuthenticatedUser()
      const outsider = await createOutsider()
      const before = await stores.userGroups.collection().countDocuments({})

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', outsider.cookies)
        .send({ name: 'Intrusos', permissions })

      expect(response.statusCode).toBe(403)
      expect(await stores.userGroups.collection().countDocuments({})).toBe(
        before,
      )
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/user-group')
        .send({ name: 'Anonimos', permissions: [] })

      expect(response.statusCode).toBe(401)
    })

    it.each([
      ['sem name', { description: null }],
      ['sem description', { name: 'V' }],
      [
        'permissions que nao e id',
        { name: 'V', description: null, permissions: ['abc'] },
      ],
      [
        'encompasses que nao e id',
        { name: 'V', description: null, encompasses: ['abc'] },
      ],
    ])('answers 422 VALIDATION_ERROR %s', async (_label, body) => {
      const { cookies, permissions } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({ permissions: [permissions[0]], ...body })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('refuses a permission or encompassed group that do not exist, without 5xx', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const ghost = '000000000000000000000000'

      const perm = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({ name: 'Fantasma P', description: null, permissions: [ghost] })
      const enc = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({
          name: 'Fantasma E',
          description: null,
          permissions: [permissions[0]],
          encompasses: [ghost],
        })

      for (const response of [perm, enc]) {
        expect(response.statusCode).toBeGreaterThanOrEqual(400)
        expect(response.statusCode).toBeLessThan(500)
      }
    })

    it('writes the encompassed one and the detail returns it', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const base = await seedUserGroup({ name: 'Base', permissions })

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({
          name: 'Grupo Novo',
          description: 'desc',
          permissions: [permissions[0]],
          encompasses: [base._id],
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.slug).toBe('grupo-novo')
      expect(response.body.trashed).toBe(false)
      const show = await supertest(kernel.server)
        .get(`/user-group/${response.body._id}`)
        .set('Cookie', cookies)
      expect(show.body.encompasses.map(String)).toEqual([base._id])
    })

    it('answers 409 GROUP_EXISTS for the name of an active group', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      await seedUserGroup({ name: 'Base', slug: 'base', permissions })

      const response = await supertest(kernel.server)
        .post('/user-group')
        .set('Cookie', cookies)
        .send({
          name: 'Base',
          description: null,
          permissions: [permissions[0]],
        })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('GROUP_EXISTS')
    })
  })
})
