import { describe, expect, it } from 'vitest'

import type { TableMember, WorkspaceTableShowResponse } from '@lowcodejs/shared'

import { TABLE_PROFILE } from './entity'
import { canAssignTableAccess, canTableAction } from './table-access'
import type { TableAccess } from './table-access'
import { makeTable, makeUser } from './test-factories'

// Fixture: only what `canTableAction` reads. A private table (no binding at all),
// so the guest role is the only source of access.
function tableWith(members: Array<TableMember>): WorkspaceTableShowResponse {
  return makeTable({
    owner: makeUser({ _id: 'dono' }),
    members,
    permissions: {},
  })
}

const EVERY_ACTION = [
  'VIEW_TABLE',
  'VIEW_FIELD',
  'CREATE_FIELD',
  'CREATE_ROW',
  'UPDATE_ROW',
  'REMOVE_ROW',
  'VIEW_ROW',
  'EXPORT_ROW_CSV',
  'IMPORT_ROW_CSV',
]

const access = (
  userId: string,
  capabilities: Array<string> = EVERY_ACTION,
): TableAccess => ({
  userId,
  groupIds: new Set(),
  capabilities: new Set(capabilities),
  privileged: false,
})

describe('canTableAction follows the backend role matrix', () => {
  it('ADMIN manages fields and records, but does not edit the table', () => {
    const table = tableWith([{ user: 'a', profile: TABLE_PROFILE.ADMIN }])
    expect(canTableAction(table, access('a'), 'CREATE_FIELD')).toBe(true)
    expect(canTableAction(table, access('a'), 'UPDATE_TABLE')).toBe(false)
  })

  it('EDITOR and CONTRIBUTOR create records on a private table', () => {
    const table = tableWith([
      { user: 'e', profile: TABLE_PROFILE.EDITOR },
      { user: 'c', profile: TABLE_PROFILE.CONTRIBUTOR },
    ])
    expect(canTableAction(table, access('e'), 'CREATE_ROW')).toBe(true)
    expect(canTableAction(table, access('c'), 'CREATE_ROW')).toBe(true)
    expect(canTableAction(table, access('e'), 'CREATE_FIELD')).toBe(false)
  })

  it('a collaborator profile meets the global capability; ADMIN does not', () => {
    const table = tableWith([
      { user: 'e', profile: TABLE_PROFILE.EDITOR },
      { user: 'a', profile: TABLE_PROFILE.ADMIN },
    ])
    const registered = ['VIEW_TABLE', 'VIEW_ROW', 'CREATE_ROW']
    expect(canTableAction(table, access('e', registered), 'CREATE_ROW')).toBe(
      true,
    )
    expect(canTableAction(table, access('e', registered), 'UPDATE_ROW')).toBe(
      false,
    )
    expect(canTableAction(table, access('e', registered), 'REMOVE_ROW')).toBe(
      false,
    )
    expect(canTableAction(table, access('a', []), 'REMOVE_ROW')).toBe(true)
  })

  it('VIEWER only reads', () => {
    const table = tableWith([{ user: 'v', profile: TABLE_PROFILE.VIEWER }])
    expect(canTableAction(table, access('v'), 'VIEW_ROW')).toBe(true)
    expect(canTableAction(table, access('v'), 'CREATE_ROW')).toBe(false)
  })

  it('CSV follows the source action: download with VIEW_ROW, upload with CREATE_ROW', () => {
    const table = tableWith([
      { user: 'e', profile: TABLE_PROFILE.EDITOR },
      { user: 'v', profile: TABLE_PROFILE.VIEWER },
    ])
    expect(canTableAction(table, access('e'), 'EXPORT_ROW_CSV')).toBe(true)
    expect(canTableAction(table, access('e'), 'IMPORT_ROW_CSV')).toBe(true)
    expect(canTableAction(table, access('v'), 'EXPORT_ROW_CSV')).toBe(true)
    expect(canTableAction(table, access('v'), 'IMPORT_ROW_CSV')).toBe(false)
  })

  it('an OWNER member creates fields', () => {
    const table = tableWith([{ user: 'o', profile: TABLE_PROFILE.OWNER }])
    expect(canTableAction(table, access('o'), 'CREATE_FIELD')).toBe(true)
  })
})

describe('canAssignTableAccess follows the backend actorCanAssign', () => {
  it('owner and privileged change owner and role; the others do not', () => {
    const table = tableWith([
      { user: 'o', profile: TABLE_PROFILE.OWNER },
      { user: 'a', profile: TABLE_PROFILE.ADMIN },
    ])

    expect(canAssignTableAccess(table, access('dono'))).toBe(true)
    expect(canAssignTableAccess(table, access('o'))).toBe(true)
    expect(
      canAssignTableAccess(table, { ...access('x'), privileged: true }),
    ).toBe(true)
    expect(canAssignTableAccess(table, access('a'))).toBe(false)
    expect(canAssignTableAccess(table, access('x'))).toBe(false)
  })
})
