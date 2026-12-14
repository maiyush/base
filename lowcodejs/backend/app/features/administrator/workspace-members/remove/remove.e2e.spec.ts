import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import { membershipOf } from '#tests/user-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace Member Remove Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('DELETE /workspaces/:_id/members/:userId', () => {
    it('admin removes a member from the environment', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'remover',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })
      const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
      const guest = await createAuthenticatedUser()
      await stores.workspaceMembers.create({
        workspace: alpha.workspace._id,
        user: guest.user._id,
        groups: own.groups.map(String),
      })

      const response = await supertest(kernel.server)
        .delete(`/workspaces/${alpha.workspace._id}/members/${guest.user._id}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(204)
      const membership = await membershipOf(alpha.workspace._id, guest.user._id)
      expect(membership.trashed).toBe(true)
    })

    it('404 WORKSPACE_MEMBER_NOT_FOUND for whoever is not a member', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'remover-fantasma',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })

      const response = await supertest(kernel.server)
        .delete(
          `/workspaces/${alpha.workspace._id}/members/507f1f77bcf86cd799439011`,
        )
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('WORKSPACE_MEMBER_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).delete(
        '/workspaces/507f1f77bcf86cd799439011/members/507f1f77bcf86cd799439011',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the last administrator cannot leave the environment', async () => {
    const { alpha } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .delete(
        `/workspaces/${alpha.workspace._id}/members/${alpha.member.user._id}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('WORKSPACE_LAST_ADMIN')
  })
})

describe('E2E Workspace Member Remove refusals', () => {
  beforeEach(() => cleanDatabase())

  async function seedGuest(
    alpha: Awaited<ReturnType<typeof createIsolatedWorkspace>>,
  ): Promise<string> {
    const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)
    const guest = await createAuthenticatedUser()
    await stores.workspaceMembers.create({
      workspace: alpha.workspace._id,
      user: guest.user._id,
      groups: own.groups.map(String),
    })
    return guest.user._id
  }

  it('answers the second removal with 404 WORKSPACE_MEMBER_NOT_FOUND', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'remover-duas-vezes',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const guestId = await seedGuest(alpha)
    const url = `/workspaces/${alpha.workspace._id}/members/${guestId}`

    const first = await supertest(kernel.server)
      .delete(url)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(first.statusCode).toBe(204)

    const second = await supertest(kernel.server)
      .delete(url)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(second.statusCode).toBe(404)
    expect(second.body.code).toBe('WORKSPACE_MEMBER_NOT_FOUND')
  })

  it('answers 403 FORBIDDEN without MANAGE_WORKSPACE and keeps the member', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'remover-sem-capacidade',
      permissionSlugs: [],
    })
    const guestId = await seedGuest(alpha)

    const response = await supertest(kernel.server)
      .delete(`/workspaces/${alpha.workspace._id}/members/${guestId}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    const membership = await membershipOf(alpha.workspace._id, guestId)
    expect(membership.trashed).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for a malformed user id', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'remover-id-ruim',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })

    const response = await supertest(kernel.server)
      .delete(`/workspaces/${alpha.workspace._id}/members/nao-e-um-id`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
