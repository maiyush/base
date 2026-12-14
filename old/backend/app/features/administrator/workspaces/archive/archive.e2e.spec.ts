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
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import { membershipOf } from '#tests/user-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

/**
 * The membership cascade of the environment archiving.
 *
 * It runs from the caller's plane, which is almost never the plane of the
 * deleted environment: whoever archives is the installation MASTER, operating from
 * any plane. `WorkspaceMember` is `scoped: false` today, and that is why the
 * explicit filter is enough; the block without a filter leaves that said, for the day the
 * model becomes scoped and the cascade turns into a silent no-op — the
 * environment vanishing from the list and everyone staying a member of it.
 */
describe('E2E Workspace Delete Cascade', () => {
  beforeEach(() => cleanDatabase())

  it('archiving an environment of another plane archives its memberships', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'cascade-beta',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(response.statusCode).toBe(204)

    const membership = await membershipOf(
      beta.workspace._id,
      beta.member.user._id,
    )

    expect(membership.trashed).toBe(true)
    expect(membership.trashedAt).not.toBeNull()

    // The membership of whoever archived stays up: the cascade belongs to the target
    // environment, and not to the current plane.
    const own = await membershipOf(master.workspace._id, master.user._id)

    expect(own.trashed).toBe(false)
  })

  it('takes the workspace out of the trash when the membership cascade fails', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'cascade-undo',
      permissionSlugs: [],
    })
    const failing = vi
      .spyOn(
        getInstanceByToken<WorkspaceMemberRepository>(
          WorkspaceMemberMongoRepository,
        ),
        'archiveAllOf',
      )
      .mockRejectedValueOnce(new Error('archiveAllOf failed on purpose'))

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
    failing.mockRestore()

    expect(response.statusCode).toBe(500)
    expect(response.body.code).toBe('ADMINISTRATOR_WORKSPACE_ARCHIVE_ERROR')

    const workspace = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })
    expect(workspace?.trashed).toBe(false)
    expect(workspace?.trashedAt).toBeNull()

    const membership = await membershipOf(
      beta.workspace._id,
      beta.member.user._id,
    )
    expect(membership.trashed).toBe(false)
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the environment admin does not delete the neighbouring environment', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(403)
  })

  it('the default environment cannot be deleted', async () => {
    // Installation MASTER: it is who can delete an environment, and precisely for
    // that reason the default guard needs to exist above them.
    const master = await createAuthenticatedUser()

    await stores.workspaces
      .collection()
      .updateOne({ _id: master.workspace._id }, { $set: { isDefault: true } })

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${master.workspace._id}/archive`)
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('WORKSPACE_IS_DEFAULT')
  })
})

describe('E2E Workspace Delete refusals', () => {
  beforeEach(() => cleanDatabase())

  // Archiving twice is a 409 of state; only a missing workspace is the 404.
  it('answers a second archive with 409 WORKSPACE_ALREADY_ARCHIVED and keeps the first date', async () => {
    const master = await createAuthenticatedUser()
    const beta = await createIsolatedWorkspace({
      slug: 'arquivar-duas',
      permissionSlugs: [],
    })
    const archive = (target: string): supertest.Test =>
      supertest(kernel.server)
        .patch(`/workspaces/${target}/archive`)
        .set('Cookie', master.cookies)
        .set('x-workspace', master.workspace.slug)

    expect((await archive(beta.workspace._id)).statusCode).toBe(204)
    const first = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })
    const again = await archive(beta.workspace._id)
    const missing = await archive('507f1f77bcf86cd799439011')

    expect(again.statusCode).toBe(409)
    expect(again.body.code).toBe('WORKSPACE_ALREADY_ARCHIVED')
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('WORKSPACE_NOT_FOUND')
    const stored = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })
    expect(stored?.trashedAt).toEqual(first?.trashedAt)
  })

  it('answers 403 to whom is not MASTER and keeps the workspace active', async () => {
    const beta = await createIsolatedWorkspace({
      slug: 'nao-master',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${beta.workspace._id}/archive`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(response.statusCode).toBe(403)
    const stored = await stores.workspaces
      .collection()
      .findOne({ _id: beta.workspace._id })
    expect(stored?.trashed).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/workspaces/nao-e-um-id/archive')
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).patch(
      '/workspaces/507f1f77bcf86cd799439011/archive',
    )

    expect(response.statusCode).toBe(401)
  })

  it('answers 404 WORKSPACE_NOT_FOUND for an id that does not exist', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/workspaces/507f1f77bcf86cd799439011/archive')
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('the archived environment leaves the list, goes to the trash and closes its routes', async () => {
    const master = await createAuthenticatedUser()
    const alpha = await createIsolatedWorkspace({
      slug: 'arquivar-lista',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .patch(`/workspaces/${alpha.workspace._id}/archive`)
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(204)
    expect(response.text).toBe('')
    const slugs = async (query: Record<string, boolean>): Promise<string[]> =>
      (
        await supertest(kernel.server)
          .get('/workspaces')
          .query(query)
          .set('Cookie', master.cookies)
      ).body.data.map((item: { slug: string }) => item.slug)
    expect(await slugs({})).not.toContain('arquivar-lista')
    expect(await slugs({ trashed: true })).toContain('arquivar-lista')
    const inside = await supertest(kernel.server)
      .get('/tables/paginated')
      .set('Cookie', master.cookies)
      .set('x-workspace', 'arquivar-lista')
    expect(inside.statusCode).toBe(404)
    expect(inside.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})
