import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedPair,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'

/**
 * The administration target environment (`WorkspaceTargetMiddleware`): the URL `:_id`
 * has to be the current plane, except for the instance MASTER. Route:
 * `GET /workspaces/:_id/members`.
 */
describe('WorkspaceTargetMiddleware', () => {
  beforeEach(() => cleanDatabase())

  async function admin(
    slug: string,
  ): ReturnType<typeof createIsolatedWorkspace> {
    return createIsolatedWorkspace({
      slug,
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
  }

  it('passes when the target is the current environment', async () => {
    const alpha = await admin('alvo-alpha')

    const response = await supertest(kernel.server)
      .get(`/workspaces/${alpha.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
  })

  it('answers a workspace the actor is no member of exactly like a missing one', async () => {
    const alpha = await admin('alvo-a')
    const beta = await admin('alvo-b')

    const foreign = await supertest(kernel.server)
      .get(`/workspaces/${beta.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    const missing = await supertest(kernel.server)
      .get('/workspaces/507f1f77bcf86cd799439011/members')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(foreign.statusCode).toBe(404)
    expect(foreign.body.code).toBe('WORKSPACE_NOT_FOUND')
    expect(foreign.body).toEqual(missing.body)
  })

  it('403 WORKSPACE_TARGET_MISMATCH to a member of the target that is not the current plane', async () => {
    const { alpha, beta } = await createIsolatedPair(
      'alvo-par',
      [AREA_CAPABILITY.MANAGE_WORKSPACE],
      { sameUser: true },
    )

    const response = await supertest(kernel.server)
      .get(`/workspaces/${beta.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('WORKSPACE_TARGET_MISMATCH')
  })

  it('404 WORKSPACE_NOT_FOUND for a non-existent target', async () => {
    const alpha = await admin('alvo-sumido')

    const response = await supertest(kernel.server)
      .get('/workspaces/507f1f77bcf86cd799439011/members')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('instance MASTER administers any environment', async () => {
    const master = await createAuthenticatedUser()
    const beta = await admin('alvo-master')

    const response = await supertest(kernel.server)
      .get(`/workspaces/${beta.workspace._id}/members`)
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(200)
  })
})
