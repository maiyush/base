import { describe, expect, it } from 'vitest'

import { makeMenu, makeTable } from '../test-factories'
import {
  getDescendantIds,
  groupByParent,
  mapMenuTree,
  menuParentId,
  menuRefName,
  menuTableId,
} from './menu-ref'

describe('menu refs', () => {
  it('reads the parent and table id from a raw id or a populated object', () => {
    const parent = makeMenu({ _id: 'parent' })
    const table = makeTable({ _id: 'table' })

    expect(menuParentId(makeMenu({ parent: 'parent' }))).toBe('parent')
    expect(menuParentId(makeMenu({ parent }))).toBe('parent')
    expect(menuParentId(makeMenu())).toBeNull()
    expect(menuTableId(makeMenu({ table: 'table' }))).toBe('table')
    expect(menuTableId(makeMenu({ table }))).toBe('table')
    expect(menuTableId(makeMenu())).toBeNull()
  })

  it('names only a populated ref', () => {
    expect(menuRefName({ name: 'Vendas' })).toBe('Vendas')
    expect(menuRefName('id-only')).toBeNull()
    expect(menuRefName(null)).toBeNull()
  })
})

describe('menu tree', () => {
  const root = makeMenu({ _id: 'root' })
  const child = makeMenu({ _id: 'child', parent: 'root' })
  const grandchild = makeMenu({ _id: 'grandchild', parent: 'child' })
  const sibling = makeMenu({ _id: 'sibling' })

  it('collects every descendant, without the root itself', () => {
    expect(
      getDescendantIds([root, child, grandchild, sibling], 'root'),
    ).toEqual(new Set(['child', 'grandchild']))
  })

  it('turns a menu whose parent was filtered out into a root', () => {
    const groups = groupByParent([grandchild, sibling])

    expect(groups.get(null)?.map((menu) => menu._id)).toEqual([
      'grandchild',
      'sibling',
    ])
  })

  it('builds nodes with their children already built', () => {
    const tree = mapMenuTree(
      [root, child, grandchild, sibling],
      (menu, children: Array<string>) => `${menu._id}(${children.join(',')})`,
    )

    expect(tree).toEqual(['root(child(grandchild()))', 'sibling()'])
  })
})
