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

describe('E2E Workspace Permanent Delete', () => {
  beforeEach(() => cleanDatabase())

  it('refuses an environment outside the trash and whoever is not MASTER', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'perm-ativo',
      permissionSlugs: [],
    })

    const active = await supertest(kernel.server)
      .delete(`/workspaces/${beta.workspace._id}`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
    expect(active.statusCode).toBe(409)
    expect(active.body.code).toBe('WORKSPACE_NOT_ARCHIVED')

    const notMaster = await supertest(kernel.server)
      .delete(`/workspaces/${beta.workspace._id}`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)
    expect(notMaster.statusCode).toBe(403)
  })

  it('deletes an environment from the trash with members, groups and the document itself', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'perm-lixo',
      permissionSlugs: [],
    })

    const trashed = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
    expect(trashed.statusCode).toBe(204)

    const response = await supertest(kernel.server)
      .delete(`/workspaces/${beta.workspace._id}`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
    expect(response.statusCode).toBe(204)

    expect(
      await stores.workspaces
        .collection()
        .countDocuments({ _id: beta.workspace._id }),
    ).toBe(0)
    expect(
      await stores.workspaceMembers
        .collection()
        .countDocuments({ workspace: beta.workspace._id }),
    ).toBe(0)
    expect(
      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        stores.userGroups
          .collection()
          .countDocuments({ workspace: beta.workspace._id }),
      ),
    ).toBe(0)
    // The MASTER environment stays intact.
    expect(
      await stores.workspaces
        .collection()
        .countDocuments({ _id: master.workspace._id }),
    ).toBe(1)
  })
})

describe('E2E Workspace Permanent Delete refusals', () => {
  beforeEach(() => cleanDatabase())

  it('answers 404 WORKSPACE_NOT_FOUND for an id that does not exist', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/workspaces/507f1f77bcf86cd799439011')
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('keeps the active workspace after the 409 WORKSPACE_NOT_ARCHIVED', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'perm-fica',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .delete(`/workspaces/${beta.workspace._id}`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(response.statusCode).toBe(409)
    expect(
      await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        stores.workspaces
          .collection()
          .countDocuments({ _id: beta.workspace._id }),
      ),
    ).toBe(1)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/workspaces/nao-e-um-id')
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete(
      '/workspaces/507f1f77bcf86cd799439011',
    )

    expect(response.statusCode).toBe(401)
  })
})
