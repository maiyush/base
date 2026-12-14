import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import { membershipOf, permissionBySlug } from '#tests/user-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace Member Invite Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('POST /workspaces/:_id/members', () => {
    it('admin invites an account with a group of their own environment', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'convite',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })
      const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
      const guest = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post(`/workspaces/${alpha.workspace._id}/members`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ user: guest.user._id, groups: own.groups.map(String) })

      expect(response.statusCode).toBe(201)
      const membership = await membershipOf(alpha.workspace._id, guest.user._id)
      expect(membership.trashed).toBe(false)
    })

    it('409 WORKSPACE_MEMBER_EXISTS for whoever is already a member', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'convite-repetido',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })
      const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

      const response = await supertest(kernel.server)
        .post(`/workspaces/${alpha.workspace._id}/members`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ user: alpha.member.user._id, groups: own.groups.map(String) })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('WORKSPACE_MEMBER_EXISTS')
    })

    it('when six simultaneous requests invite the same account, one creates and the others get 409', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'convite-corrida',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })
      const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
      const guest = await createAuthenticatedUser()
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post(`/workspaces/${alpha.workspace._id}/members`)
          .set('Cookie', alpha.member.cookies)
          .set('x-workspace', alpha.workspace.slug)
          .send({ user: guest.user._id, groups: own.groups.map(String) })

      const responses = await Promise.all(Array.from({ length: 6 }, send))

      expect(responses.map((r) => r.statusCode).sort()).toEqual([
        201, 409, 409, 409, 409, 409,
      ])
      expect(
        responses
          .filter((r) => r.statusCode === 409)
          .every((r) => r.body.code === 'WORKSPACE_MEMBER_EXISTS'),
      ).toBe(true)
    })

    it('404 USER_NOT_FOUND for a non-existent account', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'convite-fantasma',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })
      const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

      const response = await supertest(kernel.server)
        .post(`/workspaces/${alpha.workspace._id}/members`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({
          user: '507f1f77bcf86cd799439011',
          groups: own.groups.map(String),
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/workspaces/507f1f77bcf86cd799439011/members')
        .send({
          user: '507f1f77bcf86cd799439011',
          groups: ['507f1f77bcf86cd799439011'],
        })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the admin of one environment does not invite themselves to the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .post(`/workspaces/${beta.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ user: alpha.member.user._id, groups: [] })

    // Not a member of beta: the same 404 as a missing workspace (backend.md §4.6).
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})

describe('E2E Workspace Member Invite refusals', () => {
  beforeEach(() => cleanDatabase())

  it('answers 409 WORKSPACE_MEMBER_EXISTS and writes nothing', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'convite-dobrado',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const before = await stores.workspaceMembers
      .collection()
      .countDocuments({ workspace: alpha.workspace._id })

    const response = await supertest(kernel.server)
      .post(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ user: alpha.member.user._id, groups: own.groups.map(String) })

    expect(response.statusCode).toBe(409)
    expect(
      await stores.workspaceMembers
        .collection()
        .countDocuments({ workspace: alpha.workspace._id }),
    ).toBe(before)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'convite-sem-grupo',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const guest = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ user: guest.user._id, groups: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('groups')
    expect(
      await stores.workspaceMembers.collection().countDocuments({
        workspace: alpha.workspace._id,
        user: guest.user._id,
      }),
    ).toBe(0)
  })

  it('answers 403 FORBIDDEN without MANAGE_WORKSPACE and writes nothing', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'convite-sem-capacidade',
      permissionSlugs: [],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const guest = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ user: guest.user._id, groups: own.groups.map(String) })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(
      await stores.workspaceMembers.collection().countDocuments({
        workspace: alpha.workspace._id,
        user: guest.user._id,
      }),
    ).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR for a user that is not an id', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'convite-id-ruim',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

    const response = await supertest(kernel.server)
      .post(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ user: 'x', groups: own.groups.map(String) })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 404 USER_NOT_FOUND for an account in the trash', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'convite-lixeira',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const guest = await createAuthenticatedUser()
    await stores.users
      .collection()
      .updateOne(
        { _id: guest.user._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .post(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ user: guest.user._id, groups: own.groups.map(String) })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('USER_NOT_FOUND')
  })

  it('MASTER inviting to an archived environment gets 404', async () => {
    const master = await createAuthenticatedUser()
    const alpha = await createIsolatedWorkspace({
      slug: 'convite-arquivado',
      permissionSlugs: [],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const guest = await createAuthenticatedUser()
    await supertest(kernel.server)
      .patch(`/workspaces/${alpha.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .expect(204)

    const response = await supertest(kernel.server)
      .post(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', master.cookies)
      .send({ user: guest.user._id, groups: own.groups.map(String) })

    expect(response.statusCode).toBe(404)
  })

  it('the invitation keeps who invited and reinviting whoever left reactivates the membership', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'convite-de-volta',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const guest = await createAuthenticatedUser()
    const invite = (): supertest.Test =>
      supertest(kernel.server)
        .post(`/workspaces/${alpha.workspace._id}/members`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ user: guest.user._id, groups: own.groups.map(String) })

    const first = await invite()
    expect(first.statusCode).toBe(201)
    expect(String(first.body.invitedBy?._id ?? first.body.invitedBy)).toBe(
      alpha.member.user._id,
    )
    await supertest(kernel.server)
      .delete(`/workspaces/${alpha.workspace._id}/members/${guest.user._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .expect(204)

    const again = await invite()
    expect(again.statusCode).toBe(201)
  })
})

describe('E2E Workspace Member Invite groups', () => {
  beforeEach(resetIsolationSuite)

  it('answers 400 WORKSPACE_GROUP_MISMATCH for a group of another workspace or a repeated group', async () => {
    const { alpha, beta } = await makeIsolationPair()
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const foreign = await membershipOf(beta.workspace._id, beta.member.user._id)
    const guest = await createAuthenticatedUser()

    for (const groups of [
      foreign.groups.map(String),
      [String(own.groups[0]), String(own.groups[0])],
    ]) {
      const response = await supertest(kernel.server)
        .post(`/workspaces/${alpha.workspace._id}/members`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ user: guest.user._id, groups })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('WORKSPACE_GROUP_MISMATCH')
    }
  })

  it('answers 403 CANNOT_GRANT_UNHELD_PERMISSION for a group with a capability the manager lacks', async () => {
    const { alpha } = await makeIsolationPair()
    const settings = await permissionBySlug(AREA_CAPABILITY.MANAGE_SETTINGS)
    const strong = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        stores.userGroups.create({
          name: 'Forte',
          slug: 'FORTE',
          permissions: [String(settings._id)],
        }),
    )
    const guest = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ user: guest.user._id, groups: [strong._id] })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('CANNOT_GRANT_UNHELD_PERMISSION')
  })
})
