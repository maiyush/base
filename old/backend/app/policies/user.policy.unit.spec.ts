import { AREA_CAPABILITY, ROLE, type Role } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { UserFactory } from '#database/factories/user.factory'
import UserPolicy from '#policies/user.policy'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'

/**
 * `UserPolicy`, role × action (`architecture.md` §8: the policy carries the
 * matrix in the unit suite, the route proves the denial in its e2e).
 *
 * The role of each account is the id, so the fakes answer by it; the policy
 * never reads the JWT role, only the authority closure.
 */

const ROLE_BY_ID = new Map<string, Role>([
  ['master', ROLE.MASTER],
  ['admin', ROLE.ADMINISTRATOR],
  ['manager', ROLE.MANAGER],
  ['registered', ROLE.REGISTERED],
  // Manages users only inside the workspace, by membership.
  ['ws-manager', ROLE.REGISTERED],
])

/** Capabilities in the installation closure; absent means none. */
const INSTALLATION_CAPABILITIES = new Map<string, ReadonlyArray<string>>([
  ['master', [AREA_CAPABILITY.MANAGE_USERS]],
  ['admin', [AREA_CAPABILITY.MANAGE_USERS]],
])

/** Capabilities in the workspace closure (the membership); absent means none. */
const WORKSPACE_CAPABILITIES = new Map<string, ReadonlyArray<string>>([
  ['master', [AREA_CAPABILITY.MANAGE_USERS, AREA_CAPABILITY.MANAGE_WORKSPACE]],
  ['admin', [AREA_CAPABILITY.MANAGE_USERS, AREA_CAPABILITY.MANAGE_WORKSPACE]],
  ['manager', [AREA_CAPABILITY.MANAGE_USERS]],
  ['ws-manager', [AREA_CAPABILITY.MANAGE_USERS]],
])

/** Accounts that are also members of another workspace. */
const MEMBER_ELSEWHERE = new Set(['manager'])

class FakeAuthority implements Pick<
  UserGroupAuthorityService,
  keyof UserGroupAuthorityService
> {
  async grantsBeyondActor(): Promise<never> {
    throw new Error('grantsBeyondActor is not exercised here')
  }

  private roleOf(user: User | null): Role | null {
    if (!user) return null
    return ROLE_BY_ID.get(user._id) ?? null
  }

  async isMaster(user: User | null): Promise<boolean> {
    return this.roleOf(user) === ROLE.MASTER
  }

  async isPrivileged(user: User | null): Promise<boolean> {
    const role = this.roleOf(user)
    return role === ROLE.MASTER || role === ROLE.ADMINISTRATOR
  }

  async hasInstallationAuthority(user: User | null): Promise<boolean> {
    const role = this.roleOf(user)
    return role !== null && role !== ROLE.REGISTERED
  }

  async resolveInstallationCapabilities(
    user: User | null,
  ): Promise<Set<string>> {
    return new Set(INSTALLATION_CAPABILITIES.get(user?._id ?? '') ?? [])
  }

  async resolveCapabilities(user: User | null): Promise<Set<string>> {
    return new Set(WORKSPACE_CAPABILITIES.get(user?._id ?? '') ?? [])
  }

  async resolveUserGroupIds(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async capabilitiesOfGroups(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async directGroupIdsOf(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async resolveGroupSlugs(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async hasInstallationMaster(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async shouldHideMaster(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async canActOn(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async enterWorkspace(): Promise<never> {
    throw new Error('not used by this spec')
  }
}

/** Only `isMemberElsewhere` is asked; the rest throws if reached. */
const lookup = {
  async isMemberElsewhere(userId: string): Promise<boolean> {
    return MEMBER_ELSEWHERE.has(userId)
  },
}

const policy = configureServiceTest({
  service: UserPolicy,
  mocks: [
    provide(UserGroupAuthorityService, new FakeAuthority()),
    provide(WorkspaceLookupService, lookup),
  ],
})

const WORKSPACE = { _id: 'ws-1', dataDatabase: 'unit_ws_1' }

function account(id: string): User {
  return UserFactory.makeUser({ _id: id })
}

type Action = 'update' | 'updateCredentials' | 'trash' | 'delete'

type Case = Readonly<{
  actor: string
  target: string
  expected: Readonly<Record<Action, boolean>>
}>

/** Installation plane: only the protected accounts are guarded. */
const INSTALLATION_MATRIX: ReadonlyArray<Case> = [
  {
    actor: 'master',
    target: 'master',
    expected: {
      update: true,
      updateCredentials: true,
      trash: true,
      delete: true,
    },
  },
  {
    actor: 'admin',
    target: 'master',
    expected: {
      update: false,
      updateCredentials: true,
      trash: false,
      delete: false,
    },
  },
  {
    actor: 'admin',
    target: 'admin',
    expected: {
      update: false,
      updateCredentials: true,
      trash: false,
      delete: true,
    },
  },
  {
    actor: 'admin',
    target: 'registered',
    expected: {
      update: true,
      updateCredentials: true,
      trash: true,
      delete: true,
    },
  },
  {
    actor: 'manager',
    target: 'admin',
    expected: {
      update: false,
      updateCredentials: true,
      trash: false,
      delete: true,
    },
  },
]

/**
 * Workspace plane: on top of the protected accounts, nobody edits a target
 * that holds there more than they do, and whoever manages users only by the
 * membership changes credentials only of who exists only in that workspace.
 */
const WORKSPACE_MATRIX: ReadonlyArray<Case> = [
  {
    actor: 'admin',
    target: 'registered',
    expected: {
      update: true,
      updateCredentials: true,
      trash: true,
      delete: true,
    },
  },
  {
    actor: 'ws-manager',
    target: 'registered',
    expected: {
      update: true,
      updateCredentials: true,
      trash: true,
      delete: true,
    },
  },
  {
    actor: 'ws-manager',
    target: 'manager',
    // `manager` is a member elsewhere and holds installation authority.
    expected: {
      update: true,
      updateCredentials: false,
      trash: true,
      delete: true,
    },
  },
  {
    actor: 'ws-manager',
    target: 'admin',
    expected: {
      update: false,
      updateCredentials: false,
      trash: false,
      delete: true,
    },
  },
  {
    actor: 'registered',
    target: 'ws-manager',
    // The target holds MANAGE_USERS in the workspace; the actor does not.
    expected: {
      update: false,
      updateCredentials: true,
      trash: true,
      delete: true,
    },
  },
  {
    actor: 'registered',
    target: 'registered',
    expected: {
      update: true,
      updateCredentials: true,
      trash: true,
      delete: true,
    },
  },
]

const ACTIONS: ReadonlyArray<Action> = [
  'update',
  'updateCredentials',
  'trash',
  'delete',
]

async function decide(
  action: Action,
  actor: User,
  target: User,
): Promise<boolean> {
  const BY_ACTION = {
    update: (): Promise<boolean> => policy.update(actor, target),
    updateCredentials: (): Promise<boolean> =>
      policy.updateCredentials(actor, target),
    trash: (): Promise<boolean> => policy.trash(actor, target),
    delete: (): Promise<boolean> => policy.delete(actor, target),
  } satisfies Record<Action, () => Promise<boolean>>
  return BY_ACTION[action]()
}

describe('UserPolicy: installation plane', () => {
  for (const row of INSTALLATION_MATRIX) {
    for (const action of ACTIONS) {
      it(`${row.actor} → ${action} ${row.target}: ${row.expected[action]}`, async () => {
        expect(
          await decide(action, account(row.actor), account(row.target)),
        ).toBe(row.expected[action])
      })
    }
  }
})

describe('UserPolicy: workspace plane', () => {
  for (const row of WORKSPACE_MATRIX) {
    for (const action of ACTIONS) {
      it(`${row.actor} → ${action} ${row.target}: ${row.expected[action]}`, async () => {
        const allowed = await TenantScope.runWithWorkspaceScope(WORKSPACE, () =>
          decide(action, account(row.actor), account(row.target)),
        )
        expect(allowed).toBe(row.expected[action])
      })
    }
  }

  it('changing the credentials of a missing account is refused', async () => {
    const allowed = await TenantScope.runWithWorkspaceScope(WORKSPACE, () =>
      policy.updateCredentials(account('admin'), null),
    )
    expect(allowed).toBe(false)
  })
})
