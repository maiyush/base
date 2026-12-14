import { describe, expect, it } from 'vitest'

import { makeMenu } from '#/lib/test-factories'
import { getDropMode } from '#/lib/tree-nodes'
import type { DropGeometry } from '#/lib/tree-nodes'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

import { buildTree, flattenPayload } from './menu-tree'

// The tree only reads id, parent, order and name; the rest comes neutral from the factory.
function menu(
  _id: string,
  parent: string | null,
  order: number,
): AdministratorMenuShowResponse {
  return makeMenu({ _id, name: _id, parent, order })
}

/**
 * A menu whose parent went to the trash shows at the root (the parent does not come in the
 * list), and the reorder saved it with `parent: null`: restoring the parent did not
 * bring the child back.
 */
describe('flattenPayload', () => {
  const menus = [
    menu('a', null, 0),
    menu('b', null, 1),
    menu('orfao', 'pai-na-lixeira', 2),
    menu('filho-de-a', 'a', 0),
  ]

  it('at the root, the orphan keeps the parent it already had', () => {
    const items = flattenPayload(buildTree(menus), 'root')
    expect(items.find((item) => item._id === 'orfao')?.parent).toBe(
      'pai-na-lixeira',
    )
    expect(items.find((item) => item._id === 'a')?.parent).toBeNull()
  })

  it('on the whole tree too, and the child follows the tree parent', () => {
    const items = flattenPayload(buildTree(menus), 'all')
    expect(items.find((item) => item._id === 'orfao')?.parent).toBe(
      'pai-na-lixeira',
    )
    expect(items.find((item) => item._id === 'filho-de-a')?.parent).toBe('a')
  })
})

/**
 * The keyboard (`SortableKeyboardPlugin`) puts the item exactly over the
 * neighbor: the center ties, and the direction of the move decides.
 */
describe('getDropMode', () => {
  const rect = (top: number, left = 0): DropGeometry['over'] => ({
    top,
    left,
    width: 100,
    height: 40,
  })
  function drop(fromTop: number, toTop: number, left = 0): DropGeometry {
    return { active: rect(toTop, left), initialTop: fromTop, over: rect(toTop) }
  }

  it('moving up by keyboard lands before the neighbor', () => {
    expect(getDropMode(drop(40, 0), false)).toBe('before')
  })

  it('moving down by keyboard lands after the neighbor', () => {
    expect(getDropMode(drop(0, 40), false)).toBe('after')
  })

  it('dragged to the right of the target nests, when the tree allows', () => {
    expect(getDropMode(drop(0, 40, 60))).toBe('nest')
    expect(getDropMode(drop(0, 40, 60), false)).toBe('after')
  })

  it('without a measured target there is no drop', () => {
    expect(getDropMode(null)).toBeNull()
  })
})
