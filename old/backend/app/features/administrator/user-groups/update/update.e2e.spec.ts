import { AREA_CAPABILITY, ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedPair,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  installationGroup,
  permissionBySlug,
  seedUserGroup,
} from '#tests/user-seed-fixtures'
import { resetIsolationSuite } from '#tests/workspace-isolation-fixtures'

describe('E2E UserGroup Update Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /user-group/:_id', () => {
    it('must update the group successfully', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const group = await seedUserGroup({
        name: 'Owner',
        slug: 'owner',
        permissions,
      })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group?._id}`)
        .set('Cookie', cookies)
        .send({
          name: 'Owner Updated',
          description: 'Updated description',
          permissions,
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Owner Updated')
    })

    it('refuses encompassing a system group with 422 VALIDATION_ERROR on the field', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const group = await seedUserGroup({
        name: 'Owner',
        slug: 'owner',
        permissions,
      })
      const registered = await installationGroup('REGISTERED')

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group?._id}`)
        .set('Cookie', cookies)
        .send({
          name: 'Owner',
          permissions,
          encompasses: [String(registered._id)],
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors.encompasses).toContain(
        'Um grupo não pode englobar o grupo de sistema',
      )
    })

    // C9: `$set: payload` stored raw `permissions[]`, so
    // `MANAGE_USER_GROUPS` granted `MANAGE_SETTINGS` to itself and chained up to
    // MASTER.
    it('must refuse to grant a permission the actor does not have', async () => {
      await createAuthenticatedUser()
      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DE_GRUPOS',
        groupName: 'Gestor de grupos',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USER_GROUPS],
      })

      const manageGroups = await permissionBySlug(
        AREA_CAPABILITY.MANAGE_USER_GROUPS,
      )
      const manageSettings = await permissionBySlug(
        AREA_CAPABILITY.MANAGE_SETTINGS,
      )

      const group = await stores.userGroups.create({
        name: 'Comum',
        slug: 'comum',
        permissions: [manageGroups._id],
      })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id.toString()}`)
        .set('Cookie', actor.cookies)
        .send({
          permissions: [
            manageGroups._id.toString(),
            manageSettings._id.toString(),
          ],
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_GRANT_UNHELD_PERMISSION')
    })

    // C9, second half: editing the own group was self-granting.
    it('must refuse to edit a group the actor belongs to', async () => {
      await createAuthenticatedUser()
      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DE_GRUPOS',
        groupName: 'Gestor de grupos',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USER_GROUPS],
      })

      // The helper creates the group in both planes; the request runs in the
      // installation one, and it is its id the route resolves.
      const own = await installationGroup('GESTOR_DE_GRUPOS')

      const response = await supertest(kernel.server)
        .patch(`/user-group/${own._id.toString()}`)
        .set('Cookie', actor.cookies)
        .send({ name: 'Gestor de grupos turbinado' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_EDIT_OWN_GROUP')
    })

    // B10: payload validation answered 400 before the authorization, so an
    // actor who may not edit the group still learned what the payload breaks.
    it('answers 403 before validating the payload', async () => {
      await createAuthenticatedUser()
      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DE_GRUPOS',
        groupName: 'Gestor de grupos',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USER_GROUPS],
      })
      const own = await installationGroup('GESTOR_DE_GRUPOS')

      const response = await supertest(kernel.server)
        .patch(`/user-group/${own._id.toString()}`)
        .set('Cookie', actor.cookies)
        .send({ name: 'Renomeado' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('CANNOT_EDIT_OWN_GROUP')
    })

    it('answers a missing id and a trashed group with the same 404', async () => {
      const { cookies } = await createAuthenticatedUser()
      const trashed = await seedUserGroup({ name: 'Antigo', trashed: true })

      const fromTrash = await supertest(kernel.server)
        .patch(`/user-group/${trashed._id}`)
        .set('Cookie', cookies)
        .send({ name: 'Renomeado' })
      const missing = await supertest(kernel.server)
        .patch('/user-group/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)
        .send({ name: 'Renomeado' })

      expect(fromTrash.statusCode).toBe(404)
      expect(fromTrash.body.code).toBe('USER_GROUP_NOT_FOUND')
      expect(missing.body).toEqual(fromTrash.body)
      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: trashed._id })
      expect(stored?.name).toBe('Antigo')
    })

    it('answers 403 SYSTEM_GROUP_PROTECTED for a system group and writes nothing', async () => {
      const { cookies } = await createAuthenticatedUser()
      const registered = await installationGroup(ROLE.REGISTERED)

      const response = await supertest(kernel.server)
        .patch(`/user-group/${registered._id.toString()}`)
        .set('Cookie', cookies)
        .send({ name: 'Renomeado' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('SYSTEM_GROUP_PROTECTED')
      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: registered._id })
      expect(stored?.name).toBe(registered.name)
    })

    it('answers 403 to whom lacks MANAGE_USER_GROUPS and writes nothing', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()
      const group = await seedUserGroup({ name: 'Alvo' })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}`)
        .set('Cookie', outsider.cookies)
        .send({ name: 'Sequestrado' })

      expect(response.statusCode).toBe(403)
      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.name).toBe('Alvo')
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server)
        .patch('/user-group/507f1f77bcf86cd799439011')
        .send({ name: 'Anonimo' })

      expect(response.statusCode).toBe(401)
    })

    it('refuses a cycle and self-reference with 400 and stores nothing', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const ga = await seedUserGroup({ name: 'GA', slug: 'ga', permissions })
      await stores.userGroups.create({
        name: 'GB',
        slug: 'gb',
        permissions,
        encompasses: [ga._id],
      })
      const gb = await stores.userGroups.collection().findOne({ slug: 'gb' })

      const cycle = await supertest(kernel.server)
        .patch(`/user-group/${ga._id}`)
        .set('Cookie', cookies)
        .send({ encompasses: [String(gb?._id)] })
      expect(cycle.statusCode).toBe(400)
      expect(cycle.body.code).toBe('GROUP_CYCLE_DETECTED')

      const self = await supertest(kernel.server)
        .patch(`/user-group/${ga._id}`)
        .set('Cookie', cookies)
        .send({ encompasses: [ga._id] })
      expect(self.statusCode).toBe(400)
      expect(self.body.code).toBe('GROUP_SELF_REFERENCE')

      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: ga._id })
      expect(stored?.encompasses ?? []).toEqual([])
    })

    // The list comes from the create's fields (`minLength(1)`), so an empty
    // one stops at the validator, as on create.
    it('answers 422 VALIDATION_ERROR for an empty permissions list', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const group = await seedUserGroup({ name: 'Alvo', permissions })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}`)
        .set('Cookie', cookies)
        .send({ permissions: [] })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('permissions')
    })

    it.each([
      ['nome acima de 255', { name: 'x'.repeat(256) }],
      ['permissao que nao e id', { permissions: ['abc'] }],
    ])('answers 422 VALIDATION_ERROR for %s', async (_label, body) => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const group = await seedUserGroup({ name: 'Alvo', permissions })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}`)
        .set('Cookie', cookies)
        .send(body)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/user-group/abc')
        .set('Cookie', cookies)
        .send({ description: 'x' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    // `''` becomes `null` (`convertEmptyStringsToNull`), and the update refuses `null`
    // (`backend.md` §4.4): clearing the name is not omitting the key.
    it('an empty name answers 422; renaming does not change the slug and accepts the name of another group', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const other = await seedUserGroup({ name: 'Outro', permissions })
      const group = await seedUserGroup({
        name: 'Alvo',
        slug: 'alvo',
        permissions,
      })

      const empty = await supertest(kernel.server)
        .patch(`/user-group/${group._id}`)
        .set('Cookie', cookies)
        .send({ name: '' })
      expect(empty.statusCode).toBe(422)
      expect(empty.body.code).toBe('VALIDATION_ERROR')
      expect(empty.body.errors).toHaveProperty('name')

      const renamed = await supertest(kernel.server)
        .patch(`/user-group/${group._id}`)
        .set('Cookie', cookies)
        .send({ name: 'Leitores' })
      expect(renamed.statusCode).toBe(200)
      expect(renamed.body.slug).toBe('alvo')

      const duplicate = await supertest(kernel.server)
        .patch(`/user-group/${group._id}`)
        .set('Cookie', cookies)
        .send({ name: other.name })
      expect(duplicate.statusCode).toBe(200)
    })

    it('the new capability shows up in the member profile without a new login', async () => {
      const { cookies } = await createAuthenticatedUser()
      const member = await createAuthenticatedUserInGroup({
        groupSlug: 'LEITOR_FECHO',
        groupName: 'Leitor fecho',
        permissionSlugs: ['VIEW_TABLE'],
      })
      const viewTable = await permissionBySlug('VIEW_TABLE')
      const removeRow = await permissionBySlug('REMOVE_ROW')
      const capabilities = async (): Promise<string[]> =>
        (
          await supertest(kernel.server)
            .get('/profile')
            .set('Cookie', member.cookies)
        ).body.capabilities

      expect(await capabilities()).not.toContain('REMOVE_ROW')

      await supertest(kernel.server)
        .patch(`/user-group/${member.groupId}`)
        .set('Cookie', cookies)
        .send({
          permissions: [String(viewTable._id), String(removeRow._id)],
        })
        .expect(200)
      expect(await capabilities()).toContain('REMOVE_ROW')

      await supertest(kernel.server)
        .patch(`/user-group/${member.groupId}`)
        .set('Cookie', cookies)
        .send({ permissions: [String(viewTable._id)] })
        .expect(200)
      expect(await capabilities()).not.toContain('REMOVE_ROW')
    })
  })
})

describe('E2E UserGroup Update isolation between workspaces', () => {
  beforeEach(resetIsolationSuite)

  it('answers a group of another workspace with 404 and leaves it as it was', async () => {
    const { alpha, beta } = await createIsolatedPair('grupos-update', [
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

    const response = await supertest(kernel.server)
      .patch(`/user-group/${foreign._id.toString()}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Sequestrado' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('USER_GROUP_NOT_FOUND')
    const stored = await TenantScope.runWithWorkspaceScope(beta.workspace, () =>
      stores.userGroups.collection().findOne({ _id: foreign._id }),
    )
    expect(stored?.name).toBe('Grupo do beta')
  })
})
