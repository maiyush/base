import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { cleanDatabase, createIsolatedWorkspace } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import { membershipOf } from '#tests/user-seed-fixtures'

/**
 * Changing the groups of a member requires `MANAGE_WORKSPACE`, and only that: whoever
 * had it put themselves in the group with all the capabilities of the environment.
 */
describe('E2E Workspace Member Update Groups Controller', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    await TenantScope.runInInstallationScope(() =>
      stores.userGroups.collection().deleteMany({}),
    )
  })

  async function strongGroup(workspace: {
    _id: string
    slug: string
    dataDatabase: string
  }): Promise<string> {
    const slug = AREA_CAPABILITY.MANAGE_SETTINGS
    const settings =
      (await stores.permissions.collection().findOne({ slug })) ??
      (await stores.permissions.create({
        name: slug,
        slug,
        description: slug,
      }))
    const group = await TenantScope.runWithWorkspaceScope(workspace, () =>
      stores.userGroups.create({
        name: 'Tudo',
        slug: 'TUDO',
        permissions: [String(settings._id)],
      }),
    )
    return String(group._id)
  }

  it('refuses putting oneself in a group with a capability one does not have', async () => {
    // The member only has MANAGE_WORKSPACE; the strong group is another one of the same
    // environment, with MANAGE_SETTINGS.
    const weak = await createIsolatedWorkspace({
      slug: 'beta',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const tudo = await strongGroup(weak.workspace)
    const own = await membershipOf(weak.workspace._id, weak.member.user._id)

    const response = await supertest(kernel.server)
      .put(`/workspaces/${weak.workspace._id}/members/${weak.member.user._id}`)
      .set('Cookie', weak.member.cookies)
      .set('x-workspace', weak.workspace.slug)
      .send({ groups: [...own.groups.map(String), tudo] })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('CANNOT_GRANT_UNHELD_PERMISSION')
  })

  it('lets one grant what the actor already has', async () => {
    const beta = await createIsolatedWorkspace({
      slug: 'beta',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(beta.workspace._id, beta.member.user._id)

    const response = await supertest(kernel.server)
      .put(`/workspaces/${beta.workspace._id}/members/${beta.member.user._id}`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)
      .send({ groups: own.groups.map(String) })

    expect(response.statusCode).toBe(200)
  })
})

describe('E2E Workspace Member Update Groups refusals', () => {
  beforeEach(() => cleanDatabase())

  it('answers 404 WORKSPACE_MEMBER_NOT_FOUND for who is not a member', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-fantasma',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

    const response = await supertest(kernel.server)
      .put(
        `/workspaces/${alpha.workspace._id}/members/507f1f77bcf86cd799439011`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ groups: own.groups.map(String) })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_MEMBER_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-vazios',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

    const response = await supertest(kernel.server)
      .put(
        `/workspaces/${alpha.workspace._id}/members/${alpha.member.user._id}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ groups: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('groups')
    const stored = await membershipOf(
      alpha.workspace._id,
      alpha.member.user._id,
    )
    expect(stored.groups.map(String)).toEqual(own.groups.map(String))
  })

  it('answers 403 FORBIDDEN without MANAGE_WORKSPACE and writes nothing', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-sem-capacidade',
      permissionSlugs: [],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

    const response = await supertest(kernel.server)
      .put(
        `/workspaces/${alpha.workspace._id}/members/${alpha.member.user._id}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ groups: own.groups.map(String) })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    const stored = await membershipOf(
      alpha.workspace._id,
      alpha.member.user._id,
    )
    expect(stored.groups.map(String)).toEqual(own.groups.map(String))
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .put(
        '/workspaces/507f1f77bcf86cd799439011/members/507f1f77bcf86cd799439011',
      )
      .send({ groups: ['507f1f77bcf86cd799439011'] })

    expect(response.statusCode).toBe(401)
  })

  it('answers 422 VALIDATION_ERROR for a malformed user id', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-id-ruim',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

    const response = await supertest(kernel.server)
      .put(`/workspaces/${alpha.workspace._id}/members/nao-e-id`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ groups: own.groups.map(String) })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 409 WORKSPACE_LAST_ADMIN when the last manager would lose the capability', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-ultimo-admin',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const plain = await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      stores.userGroups.create({
        name: 'Comum',
        slug: 'COMUM',
        permissions: [],
      }),
    )

    const response = await supertest(kernel.server)
      .put(
        `/workspaces/${alpha.workspace._id}/members/${alpha.member.user._id}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ groups: [plain._id] })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('WORKSPACE_LAST_ADMIN')
  })

  it('answers 400 WORKSPACE_GROUP_MISMATCH for a group of another workspace', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-alheio-alpha',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const beta = await createIsolatedWorkspace({
      slug: 'grupos-alheio-beta',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const foreign = await membershipOf(beta.workspace._id, beta.member.user._id)

    const response = await supertest(kernel.server)
      .put(
        `/workspaces/${alpha.workspace._id}/members/${alpha.member.user._id}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ groups: foreign.groups.map(String) })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('WORKSPACE_GROUP_MISMATCH')
  })

  it('the member profile reflects the new group in the environment', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-perfil',
      // It only grants what it has: CREATE_TABLE goes along.
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE, 'CREATE_TABLE'],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const guest = await createIsolatedWorkspace({
      slug: 'grupos-perfil-outro',
      // Seeds the capability alpha's group grants.
      permissionSlugs: ['CREATE_TABLE'],
    })
    const createTable = await stores.permissions
      .collection()
      .findOne({ slug: 'CREATE_TABLE' })
    const tables = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        stores.userGroups.create({
          name: 'Tabelas',
          slug: 'TABELAS',
          permissions: [String(createTable?._id)],
        }),
    )
    await stores.workspaceMembers.create({
      workspace: alpha.workspace._id,
      user: guest.member.user._id,
      groups: own.groups.map(String),
    })

    await supertest(kernel.server)
      .put(
        `/workspaces/${alpha.workspace._id}/members/${guest.member.user._id}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ groups: [tables._id] })
      .expect(200)

    const profile = await supertest(kernel.server)
      .get('/profile')
      .set('Cookie', guest.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(profile.statusCode).toBe(200)
    expect(profile.body.capabilities).toContain('CREATE_TABLE')
    expect(profile.body.capabilities).not.toContain('MANAGE_WORKSPACE')
  })
})
