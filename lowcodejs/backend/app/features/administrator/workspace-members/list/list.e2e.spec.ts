import { AREA_CAPABILITY } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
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
 * A member whose user was deleted (or is in the trash) came out with `user: null`
 * and the Environments screen broke reading `member.user.name`.
 */
describe('E2E Workspace Member List Controller', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    await TenantScope.runInInstallationScope(() =>
      stores.userGroups.collection().deleteMany({}),
    )
  })

  it('does not return the link of a non-existent user nor one in the trash', async () => {
    const admin = await createIsolatedWorkspace({
      slug: 'membros',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })
    const own = await membershipOf(admin.workspace._id, admin.member.user._id)

    const trashedUser = await stores.users.create({
      name: 'Lixeira',
      email: 'lixeira@example.com',
      password: 'x',
      group: own.groups.map(String)[0],
    })
    await stores.users
      .collection()
      .updateOne(
        { _id: trashedUser._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    await stores.workspaceMembers.create({
      workspace: admin.workspace._id,
      user: new ObjectId().toString(),
      groups: own.groups.map(String),
    })
    await stores.workspaceMembers.create({
      workspace: admin.workspace._id,
      user: trashedUser._id,
      groups: own.groups.map(String),
    })

    const response = await supertest(kernel.server)
      .get(`/workspaces/${admin.workspace._id}/members`)
      .set('Cookie', admin.member.cookies)
      .set('x-workspace', admin.workspace.slug)

    expect(response.statusCode).toBe(200)
    expect(response.body.data).toHaveLength(1)
    expect(response.body.data[0].user._id).toBe(admin.member.user._id)
    expect(response.body.data[0].user.trashed).toBeUndefined()
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the admin of one environment does not list the members of the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .get(`/workspaces/${beta.workspace._id}/members`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    // Not a member of beta: the same 404 as a missing workspace (backend.md §4.6).
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('MASTER on the installation plan: malformed id 422, missing 404', async () => {
    const master = await createAuthenticatedUser()

    const malformed = await supertest(kernel.server)
      .get('/workspaces/nao-e-id/members')
      .set('Cookie', master.cookies)
    const missing = await supertest(kernel.server)
      .get('/workspaces/507f1f77bcf86cd799439011/members')
      .set('Cookie', master.cookies)

    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})
