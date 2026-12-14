import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { membershipOf } from '#tests/user-seed-fixtures'

describe('E2E Workspace Group List Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('GET /workspaces/:_id/groups', () => {
    it('admin lists the groups of their own environment', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'grupos',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })
      const own = await membershipOf(alpha.workspace._id, alpha.member.user._id)

      const response = await supertest(kernel.server)
        .get(`/workspaces/${alpha.workspace._id}/groups`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(200)
      expect(JSON.stringify(response.body)).toContain(String(own.groups[0]))
    })

    // Not a member of the neighbour: the same 404 as a non-existent environment (backend.md §4.6).
    it('404 WORKSPACE_NOT_FOUND for the neighbouring environment', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'grupos-alpha',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })
      const beta = await createIsolatedWorkspace({
        slug: 'grupos-beta',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })

      const response = await supertest(kernel.server)
        .get(`/workspaces/${beta.workspace._id}/groups`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/workspaces/507f1f77bcf86cd799439011/groups',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Workspace Group List refusals', () => {
  beforeEach(() => cleanDatabase())

  it('answers 403 FORBIDDEN without MANAGE_WORKSPACE in the own workspace', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-sem-capacidade',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .get(`/workspaces/${alpha.workspace._id}/groups`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
  })

  it('answers 403 WORKSPACE_TARGET_MISMATCH to a member for a malformed workspace id', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'grupos-id-ruim',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })

    const response = await supertest(kernel.server)
      .get('/workspaces/nao-e-um-id/groups')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    // A malformed id names no workspace: only an instance MASTER goes on to
    // the 422 of the validator.
    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('WORKSPACE_TARGET_MISMATCH')
  })

  it('MASTER on the installation plan: malformed id 422, missing 404', async () => {
    const master = await createAuthenticatedUser()

    const malformed = await supertest(kernel.server)
      .get('/workspaces/nao-e-id/groups')
      .set('Cookie', master.cookies)
    const missing = await supertest(kernel.server)
      .get('/workspaces/507f1f77bcf86cd799439011/groups')
      .set('Cookie', master.cookies)

    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})
