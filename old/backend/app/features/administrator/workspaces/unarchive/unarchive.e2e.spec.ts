import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import WorkspaceMemberMongoRepository from '#repositories/workspace-member/workspace-member.mongo.repository'
import type { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedWorkspace,
  createOutsider,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import { membershipOf } from '#tests/user-seed-fixtures'

/**
 * The return of the membership cascade on restore.
 *
 * Without it the environment comes back **empty**: not even the owner gets in. As in the delete, the
 * cascade runs from the caller's plane, which is not the plane of the restored
 * environment, and that is why the `updateMany` stays in the block without a filter.
 */
describe('E2E Workspace Restore Cascade', () => {
  beforeEach(() => cleanDatabase())

  it('puts the workspace back in the trash when the membership cascade fails', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'restore-undo',
      permissionSlugs: [],
    })

    const archived = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
    expect(archived.statusCode).toBe(204)

    const before = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })

    const failing = vi
      .spyOn(
        getInstanceByToken<WorkspaceMemberRepository>(
          WorkspaceMemberMongoRepository,
        ),
        'restoreArchivedOf',
      )
      .mockRejectedValueOnce(new Error('restoreArchivedOf failed on purpose'))
    const restored = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/unarchive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
    failing.mockRestore()

    expect(restored.statusCode).toBe(500)
    expect(restored.body.code).toBe('ADMINISTRATOR_WORKSPACE_UNARCHIVE_ERROR')

    const workspace = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })
    expect(workspace?.trashed).toBe(true)
    expect(workspace?.trashedAt).toEqual(before?.trashedAt)
  })

  it('restoring an environment of another plane gives back its memberships', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'restore-beta',
      permissionSlugs: [],
    })

    const archived = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(archived.statusCode).toBe(204)

    const restored = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/unarchive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(restored.statusCode).toBe(200)

    const membership = await membershipOf(
      beta.workspace._id,
      beta.member.user._id,
    )

    expect(membership.trashed).toBe(false)
    expect(membership.trashedAt).toBeNull()
  })

  it('whoever was removed before the archiving does not come back with the environment', async () => {
    // The restore unlocked every membership in the trash, including that of whoever
    // had been removed on purpose before: restoring is not reinviting.
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'restore-gamma',
      permissionSlugs: [],
    })
    const removedAt = new Date(Date.now() - 60_000)
    await stores.workspaceMembers
      .collection()
      .updateOne(
        { workspace: beta.workspace._id, user: beta.member.user._id },
        { $set: { trashed: true, trashedAt: removedAt } },
      )

    await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
      .expect(204)
    await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/unarchive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
      .expect(200)

    const membership = await membershipOf(
      beta.workspace._id,
      beta.member.user._id,
    )
    expect(membership.trashed).toBe(true)
  })
})

describe('E2E Workspace Restore refusals', () => {
  beforeEach(() => cleanDatabase())

  // An active workspace is a 409 of state; only a missing one is the 404.
  it('answers an active workspace with 409 WORKSPACE_NOT_ARCHIVED', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'restaurar-ativo',
      permissionSlugs: [],
    })
    const restore = (target: string): supertest.Test =>
      supertest(kernel.server)
        .patch(`/workspaces/${target}/unarchive`)
        .set('Cookie', master.cookies)
        .set('x-workspace', master.workspace.slug)

    const active = await restore(beta.workspace._id)
    const missing = await restore('507f1f77bcf86cd799439011')

    expect(active.statusCode).toBe(409)
    expect(active.body.code).toBe('WORKSPACE_NOT_ARCHIVED')
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('WORKSPACE_NOT_FOUND')
    const stored = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })
    expect(stored?.trashed).toBe(false)
  })

  it('answers 403 to whom is not MASTER and keeps it archived', async () => {
    await createAuthenticatedUser()
    const outsider = await createOutsider()
    const beta = await createIsolatedWorkspace({
      slug: 'restaurar-sem-papel',
      permissionSlugs: [],
    })
    await stores.workspaces
      .collection()
      .updateOne(
        { _id: beta.workspace._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/unarchive`)
      .set('Cookie', outsider.cookies)

    expect(response.statusCode).toBe(403)
    const stored = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })
    expect(stored?.trashed).toBe(true)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).patch(
      '/workspaces/507f1f77bcf86cd799439011/unarchive',
    )

    expect(response.statusCode).toBe(401)
  })

  it('id malformado 422, inexistente 404 WORKSPACE_NOT_FOUND', async () => {
    const master = await createAuthenticatedUser()

    const malformed = await supertest(kernel.server)
      .patch('/workspaces/nao-e-id/unarchive')
      .set('Cookie', master.cookies)
    const missing = await supertest(kernel.server)
      .patch('/workspaces/507f1f77bcf86cd799439011/unarchive')
      .set('Cookie', master.cookies)

    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('the restored environment comes back active and leaves the trash', async () => {
    const master = await createAuthenticatedUser()
    const alpha = await createIsolatedWorkspace({
      slug: 'restaurar-ativo',
      permissionSlugs: [],
    })
    await supertest(kernel.server)
      .patch(`/workspaces/${alpha.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .expect(204)

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${alpha.workspace._id}/unarchive`)
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({
      _id: alpha.workspace._id,
      trashed: false,
      trashedAt: null,
    })
    const member = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    expect(member.statusCode).toBe(200)
  })
})
