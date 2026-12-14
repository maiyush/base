import { AREA_CAPABILITY, ROLE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import UserGroupService from '#services/user-group/user-group.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E UserGroup List Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /user-group', () => {
    it('must return the list of groups', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/user-group')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(Array.isArray(response.body)).toBe(true)
    })
  })
})

/**
 * `ensureSystemGroups` runs in the seed of every boot and in `systemGroup()`, and did
 * an `$addToSet` of all default capabilities on each call: the one the admin
 * revoked from the system group came back on its own.
 */
describe('E2E System groups > revoked capability', () => {
  async function chatPermissionId(): Promise<string> {
    const permission = await stores.permissions
      .collection()
      .findOne({ slug: AREA_CAPABILITY.MANAGE_CHAT })
    return String(permission?._id)
  }

  async function registeredPermissions(workspaceId: string): Promise<string[]> {
    const group = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.userGroups
        .collection()
        .findOne({ slug: ROLE.REGISTERED, workspace: workspaceId }),
    )
    return (group?.permissions ?? []).map(String)
  }

  it('a revoked capability does not come back on the next ensureSystemGroups', async () => {
    const { workspace } = await createAuthenticatedUser()
    const groups = getInstanceByToken<UserGroupService>(UserGroupService)
    const chat = await chatPermissionId()

    await groups.ensureSystemGroups(workspace._id)
    expect(await registeredPermissions(workspace._id)).toContain(chat)

    // The admin removes chat from the environment's Registered group.
    await TenantScope.runWithWorkspaceScope(workspace, () =>
      stores.userGroups
        .collection()
        .updateOne({ slug: ROLE.REGISTERED }, { $pull: { permissions: chat } }),
    )

    await groups.ensureSystemGroups(workspace._id)

    expect(await registeredPermissions(workspace._id)).not.toContain(chat)
  })

  it('a new default capability still reaches the group that already existed', async () => {
    const { workspace } = await createAuthenticatedUser()
    const groups = getInstanceByToken<UserGroupService>(UserGroupService)
    const chat = await chatPermissionId()
    await groups.ensureSystemGroups(workspace._id)

    // As if MANAGE_CHAT were a new capability of this version: the group does not
    // have it and the system never granted it.
    await TenantScope.runWithWorkspaceScope(workspace, () =>
      stores.userGroups
        .collection()
        .updateOne(
          { slug: ROLE.REGISTERED },
          { $pull: { permissions: chat, grantedByDefault: chat } },
        ),
    )

    await groups.ensureSystemGroups(workspace._id)

    expect(await registeredPermissions(workspace._id)).toContain(chat)
  })
})
