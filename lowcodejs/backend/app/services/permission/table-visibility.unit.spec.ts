import {
  PERMISSION_TARGET,
  ROLE,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  ACCESS_DENIAL,
} from '@lowcodejs/shared'
import type { Table, User, ValueOf } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { UserFactory } from '#database/factories/user.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import PermissionService from '#services/permission/permission.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'

/**
 * The table record rule (`backend.md` §4.6): role × action, and the uniform
 * 404. A table the actor reaches by no action answers `TABLE_HIDDEN` (404
 * `TABLE_NOT_FOUND`, like a missing slug); a table the actor sees but cannot
 * act on answers `INSUFFICIENT_PERMISSIONS` (403).
 */

/** What the actor holds in the group closure; each case sets it. */
const closure = {
  groupIds: new Set<string>(),
  capabilities: new Set<string>(),
  privileged: false,
}

class FakeAuthority implements Pick<
  UserGroupAuthorityService,
  keyof UserGroupAuthorityService
> {
  async grantsBeyondActor(): Promise<never> {
    throw new Error('grantsBeyondActor is not exercised here')
  }

  async resolveUserGroupIds(): Promise<Set<string>> {
    return closure.groupIds
  }

  async resolveCapabilities(): Promise<Set<string>> {
    return closure.capabilities
  }

  async isPrivileged(): Promise<boolean> {
    return closure.privileged
  }

  async resolveInstallationCapabilities(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async capabilitiesOfGroups(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async hasInstallationAuthority(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async directGroupIdsOf(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async resolveGroupSlugs(): Promise<never> {
    throw new Error('not used by this spec')
  }

  async isMaster(): Promise<never> {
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

/** The stores are not reached: `authorize` gets the table and the actor. */
const unusedStores = {}

const permission = configureServiceTest({
  service: PermissionService,
  mocks: [
    provide(UserGroupAuthorityService, new FakeAuthority()),
    provide(TableRepository, unusedStores),
    provide(UserRepository, unusedStores),
  ],
})

const ACTOR_ID = 'actor-1'
const GROUP_ID = 'group-1'

type Outcome = 'ALLOW' | 'OWN' | 'FORBIDDEN' | 'HIDDEN'

const A = TABLE_PERMISSION

const ACTIONS = [
  A.VIEW_TABLE,
  A.UPDATE_TABLE,
  A.CREATE_FIELD,
  A.VIEW_ROW,
  A.CREATE_ROW,
  A.UPDATE_ROW,
  A.REMOVE_ROW,
] as const

type Action = (typeof ACTIONS)[number]

type Row = Readonly<{
  role: string
  table: () => Table
  closure?: Readonly<{ capabilities: ReadonlyArray<string> }>
  expected: Readonly<Record<Action, Outcome>>
}>

function memberTable(profile: ValueOf<typeof TABLE_PROFILE>): Table {
  return TableFactory.makeTable({ members: [{ user: ACTOR_ID, profile }] })
}

const EVERY_ALLOW = {
  VIEW_TABLE: 'ALLOW',
  UPDATE_TABLE: 'ALLOW',
  CREATE_FIELD: 'ALLOW',
  VIEW_ROW: 'ALLOW',
  CREATE_ROW: 'ALLOW',
  UPDATE_ROW: 'ALLOW',
  REMOVE_ROW: 'ALLOW',
} as const satisfies Record<Action, Outcome>

const EVERY_HIDDEN = {
  VIEW_TABLE: 'HIDDEN',
  UPDATE_TABLE: 'HIDDEN',
  CREATE_FIELD: 'HIDDEN',
  VIEW_ROW: 'HIDDEN',
  CREATE_ROW: 'HIDDEN',
  UPDATE_ROW: 'HIDDEN',
  REMOVE_ROW: 'HIDDEN',
} as const satisfies Record<Action, Outcome>

/** Every table action as a capability: the collaborator profile is not cut. */
const EVERY_CAPABILITY = Object.values(A)

/** The REGISTERED system group: no UPDATE_ROW or REMOVE_ROW. */
const REGISTERED_CAPABILITIES = [
  A.VIEW_TABLE,
  A.VIEW_FIELD,
  A.VIEW_ROW,
  A.CREATE_ROW,
  A.EXPORT_ROW_CSV,
  A.IMPORT_ROW_CSV,
]

const MATRIX: ReadonlyArray<Row> = [
  {
    role: 'owner',
    table: (): Table =>
      TableFactory.makeTable({
        owner: UserFactory.makeUser({ _id: ACTOR_ID }),
      }),
    expected: EVERY_ALLOW,
  },
  {
    role: 'member ADMIN',
    table: (): Table => memberTable(TABLE_PROFILE.ADMIN),
    expected: { ...EVERY_ALLOW, UPDATE_TABLE: 'FORBIDDEN' },
  },
  {
    role: 'member EDITOR',
    table: (): Table => memberTable(TABLE_PROFILE.EDITOR),
    closure: { capabilities: EVERY_CAPABILITY },
    expected: {
      ...EVERY_ALLOW,
      UPDATE_TABLE: 'FORBIDDEN',
      CREATE_FIELD: 'FORBIDDEN',
    },
  },
  {
    role: 'member CONTRIBUTOR',
    table: (): Table => memberTable(TABLE_PROFILE.CONTRIBUTOR),
    closure: { capabilities: EVERY_CAPABILITY },
    expected: {
      ...EVERY_ALLOW,
      UPDATE_TABLE: 'FORBIDDEN',
      CREATE_FIELD: 'FORBIDDEN',
      UPDATE_ROW: 'OWN',
      REMOVE_ROW: 'OWN',
    },
  },
  {
    role: 'member VIEWER',
    table: (): Table => memberTable(TABLE_PROFILE.VIEWER),
    closure: { capabilities: EVERY_CAPABILITY },
    expected: {
      ...EVERY_ALLOW,
      UPDATE_TABLE: 'FORBIDDEN',
      CREATE_FIELD: 'FORBIDDEN',
      CREATE_ROW: 'FORBIDDEN',
      UPDATE_ROW: 'FORBIDDEN',
      REMOVE_ROW: 'FORBIDDEN',
    },
  },
  {
    // The profile meets the global capability, like the group binding: a
    // REGISTERED account as EDITOR neither edits nor removes rows.
    role: 'member EDITOR with the REGISTERED capabilities',
    table: (): Table => memberTable(TABLE_PROFILE.EDITOR),
    closure: { capabilities: REGISTERED_CAPABILITIES },
    expected: {
      ...EVERY_ALLOW,
      UPDATE_TABLE: 'FORBIDDEN',
      CREATE_FIELD: 'FORBIDDEN',
      UPDATE_ROW: 'FORBIDDEN',
      REMOVE_ROW: 'FORBIDDEN',
    },
  },
  {
    role: 'member CONTRIBUTOR without capabilities',
    table: (): Table => memberTable(TABLE_PROFILE.CONTRIBUTOR),
    closure: { capabilities: [] },
    expected: {
      VIEW_TABLE: 'FORBIDDEN',
      UPDATE_TABLE: 'FORBIDDEN',
      CREATE_FIELD: 'FORBIDDEN',
      VIEW_ROW: 'FORBIDDEN',
      CREATE_ROW: 'FORBIDDEN',
      UPDATE_ROW: 'FORBIDDEN',
      REMOVE_ROW: 'FORBIDDEN',
    },
  },
  {
    role: 'group bound to VIEW_TABLE and VIEW_ROW (with the capabilities)',
    table: (): Table =>
      TableFactory.makeTable({
        permissions: {
          VIEW_TABLE: { kind: PERMISSION_TARGET.GROUP, group: GROUP_ID },
          VIEW_ROW: { kind: PERMISSION_TARGET.GROUP, group: GROUP_ID },
          UPDATE_ROW: { kind: PERMISSION_TARGET.NOBODY, group: null },
        },
      }),
    closure: { capabilities: [A.VIEW_TABLE, A.VIEW_ROW] },
    expected: {
      ...EVERY_ALLOW,
      UPDATE_TABLE: 'FORBIDDEN',
      CREATE_FIELD: 'FORBIDDEN',
      CREATE_ROW: 'FORBIDDEN',
      UPDATE_ROW: 'FORBIDDEN',
      REMOVE_ROW: 'FORBIDDEN',
    },
  },
  {
    role: 'group bound but without the capability',
    table: (): Table =>
      TableFactory.makeTable({
        permissions: {
          VIEW_TABLE: { kind: PERMISSION_TARGET.GROUP, group: GROUP_ID },
        },
      }),
    closure: { capabilities: [] },
    expected: EVERY_HIDDEN,
  },
  {
    role: 'stranger to a survey (public CREATE_ROW)',
    table: (): Table =>
      TableFactory.makeTable({
        permissions: {
          CREATE_ROW: { kind: PERMISSION_TARGET.PUBLIC, group: null },
        },
      }),
    expected: {
      VIEW_TABLE: 'FORBIDDEN',
      UPDATE_TABLE: 'FORBIDDEN',
      CREATE_FIELD: 'FORBIDDEN',
      VIEW_ROW: 'FORBIDDEN',
      CREATE_ROW: 'ALLOW',
      UPDATE_ROW: 'FORBIDDEN',
      REMOVE_ROW: 'FORBIDDEN',
    },
  },
  {
    role: 'stranger (no binding at all)',
    table: (): Table => TableFactory.makeTable({ permissions: null }),
    expected: EVERY_HIDDEN,
  },
  {
    role: 'stranger (every binding NOBODY)',
    table: (): Table =>
      TableFactory.makeTable({
        permissions: {
          VIEW_TABLE: { kind: PERMISSION_TARGET.NOBODY, group: null },
          VIEW_ROW: { kind: PERMISSION_TARGET.NOBODY, group: null },
        },
      }),
    expected: EVERY_HIDDEN,
  },
]

describe('PermissionService: table role × action matrix', () => {
  beforeEach(() => {
    closure.groupIds = new Set([GROUP_ID])
    closure.capabilities = new Set()
    closure.privileged = false
  })

  async function outcome(table: Table, action: Action): Promise<Outcome> {
    const actor: User = UserFactory.makeUser({ _id: ACTOR_ID })
    const result = await permission.authorize({
      table,
      userId: ACTOR_ID,
      userRole: ROLE.REGISTERED,
      user: actor,
      requiredPermission: action,
      httpMethod: 'GET',
    })

    if (result.allowed && result.ownership?.ownOnly) return 'OWN'
    if (result.allowed) return 'ALLOW'
    if (result.denial === ACCESS_DENIAL.TABLE_HIDDEN) return 'HIDDEN'
    expect(result.denial).toBe(ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS)
    return 'FORBIDDEN'
  }

  for (const row of MATRIX) {
    for (const action of ACTIONS) {
      it(`${row.role} · ${action} → ${row.expected[action]}`, async () => {
        closure.capabilities = new Set(row.closure?.capabilities ?? [])

        expect(await outcome(row.table(), action)).toBe(row.expected[action])
      })
    }
  }

  it('a privileged actor reaches every table, even one with no binding', async () => {
    closure.privileged = true

    for (const action of ACTIONS) {
      expect(
        await outcome(TableFactory.makeTable({ permissions: null }), action),
      ).toBe('ALLOW')
    }
  })

  it('an anonymous visitor still gets 401 on a private table, never the 404', async () => {
    const result = await permission.authorize({
      table: TableFactory.makeTable({ permissions: null }),
      requiredPermission: A.VIEW_TABLE,
      httpMethod: 'GET',
    })

    expect(result).toEqual({
      allowed: false,
      denial: ACCESS_DENIAL.UNAUTHENTICATED,
    })
  })
})
