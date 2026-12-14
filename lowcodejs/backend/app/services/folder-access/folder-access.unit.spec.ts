import { FIELD_TYPE, PERMISSION_TARGET, TABLE_STYLE } from '@lowcodejs/shared'
import type { Category, Table, TableStyle } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { fromContainer } from '#tests/di-fixtures'

import FolderAccessService from './folder-access.service'

const service = fromContainer<FolderAccessService>(FolderAccessService)

const SECRET = { kind: PERMISSION_TARGET.GROUP, group: 'diretoria' }

function tableWith(
  category: Category[],
  style: TableStyle = TABLE_STYLE.FILES,
): Table {
  return TableFactory.makeTable({
    style,
    fields: [
      FieldFactory.makeField({
        slug: 'pastas',
        type: FIELD_TYPE.CATEGORY,
        category,
      }),
    ],
  })
}

const TREE: Category[] = [
  {
    id: 'rh',
    label: 'RH',
    permissions: { VIEW_ROW: SECRET },
    children: [{ id: 'folha', label: 'Folha', children: [] }],
  },
  { id: 'publico', label: 'Público', children: [] },
]

const OUTSIDER = { userId: 'u1', groupIds: new Set<string>(['equipe']) }
const BOARD = { userId: 'u2', groupIds: new Set<string>(['diretoria']) }

function rulesOf(
  tree: Category[],
): NonNullable<ReturnType<FolderAccessService['rules']>> {
  const rules = service().rules(tableWith(tree), 'VIEW_ROW')
  expect(rules).not.toBeNull()
  return rules ?? { slug: '', effective: new Map() }
}

describe('folder-access', () => {
  it('has no rules when no folder restricts, or off the FILES style', () => {
    expect(
      service().rules(
        tableWith([{ id: 'a', label: 'A', children: [] }]),
        'VIEW_ROW',
      ),
    ).toBeNull()
    expect(
      service().rules(tableWith(TREE, TABLE_STYLE.LIST), 'VIEW_ROW'),
    ).toBeNull()
  })

  it('subfolders inherit the parent rule', () => {
    const rules = rulesOf(TREE)
    expect(rules.effective.get('folha')).toEqual(SECRET)
    expect(rules.effective.get('publico')).toBeNull()
  })

  it('a row passes when any of its folders admits, or when it has none', () => {
    const rules = rulesOf(TREE)

    expect(
      service().rowAdmitted(rules, OUTSIDER, { _id: 'r', pastas: ['folha'] }),
    ).toBe(false)
    expect(
      service().rowAdmitted(rules, OUTSIDER, {
        _id: 'r',
        pastas: ['folha', 'publico'],
      }),
    ).toBe(true)
    expect(
      service().rowAdmitted(rules, OUTSIDER, { _id: 'r', pastas: [] }),
    ).toBe(true)
    expect(
      service().rowAdmitted(rules, BOARD, { _id: 'r', pastas: ['folha'] }),
    ).toBe(true)
  })

  it('lists only the admitted folders plus the rows without folder', () => {
    expect(service().listQuery(rulesOf(TREE), OUTSIDER)).toEqual({
      pastas: { $in: ['publico', null, []] },
    })
  })

  it('a target folder must admit the writer', () => {
    const rules = rulesOf(TREE)
    expect(service().targetsAdmitted(rules, OUTSIDER, ['publico'])).toBe(true)
    expect(service().targetsAdmitted(rules, OUTSIDER, ['rh'])).toBe(false)
  })
})
