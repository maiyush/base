import { WORKSPACE_TARGET } from '@lowcodejs/shared'
import type { User, Workspace } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { UserFactory } from '#database/factories/user.factory'
import WorkspacePolicy from '#policies/workspace.policy'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'

/**
 * `WorkspacePolicy.target`, actor × target (`backend.md` §4.6): the current
 * plane and the instance MASTER act; a member of another workspace sees it and
 * gets the 403; a stranger gets the 404 of a missing workspace.
 */

const MASTER_ID = 'master'
/** `member-of-b` is a member of workspace B; nobody else is. */
const MEMBERSHIPS = new Set(['member-of-b:ws-b'])

/** Only `isMaster` is asked; the rest throws if reached. */
const authority = {
  async isMaster(user: User | null): Promise<boolean> {
    return user?._id === MASTER_ID
  },
}

const lookup = {
  async isMemberOf(userId: string, workspaceId: string): Promise<boolean> {
    return MEMBERSHIPS.has(`${userId}:${workspaceId}`)
  },
}

const policy = configureServiceTest({
  service: WorkspacePolicy,
  mocks: [
    provide(UserGroupAuthorityService, authority),
    provide(WorkspaceLookupService, lookup),
  ],
})

function workspace(id: string): Workspace {
  return {
    _id: id,
    name: id,
    slug: id,
    description: null,
    logo: null,
    dataDatabase: `unit_${id}`,
    storagePrefix: `${id}/`,
    isDefault: false,
    owner: 'owner-1',
    createdAt: new Date(),
    updatedAt: null,
    trashedAt: null,
    trashed: false,
  }
}

const PLANE_A = { _id: 'ws-a', dataDatabase: 'unit_ws_a' }

function targetFromA(
  actorId: string,
  target: Workspace | null,
): Promise<string> {
  return TenantScope.runWithWorkspaceScope(PLANE_A, () =>
    policy.target(UserFactory.makeUser({ _id: actorId }), target),
  )
}

describe('WorkspacePolicy.target', () => {
  it('a missing workspace is HIDDEN for everyone, even the MASTER', async () => {
    expect(await targetFromA(MASTER_ID, null)).toBe(WORKSPACE_TARGET.HIDDEN)
  })

  it('the current plane is ALLOWED', async () => {
    expect(await targetFromA('anyone', workspace('ws-a'))).toBe(
      WORKSPACE_TARGET.ALLOWED,
    )
  })

  it('the instance MASTER is ALLOWED on another workspace', async () => {
    expect(await targetFromA(MASTER_ID, workspace('ws-b'))).toBe(
      WORKSPACE_TARGET.ALLOWED,
    )
  })

  it('a member of the other workspace sees it: FORBIDDEN (403)', async () => {
    expect(await targetFromA('member-of-b', workspace('ws-b'))).toBe(
      WORKSPACE_TARGET.FORBIDDEN,
    )
  })

  it('a stranger to the other workspace gets HIDDEN (404), like a missing one', async () => {
    expect(await targetFromA('stranger', workspace('ws-b'))).toBe(
      WORKSPACE_TARGET.HIDDEN,
    )
  })

  it('no actor gets HIDDEN outside the current plane', async () => {
    const decision = await TenantScope.runWithWorkspaceScope(PLANE_A, () =>
      policy.target(null, workspace('ws-b')),
    )
    expect(decision).toBe(WORKSPACE_TARGET.HIDDEN)
  })
})
