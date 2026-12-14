import { describe, expect, it } from 'vitest'

import { CategoryTree } from './category-tree.js'
import type { Category } from './field.js'

const ARTICLES: Category = {
  id: 'a',
  label: 'Artigos',
  children: [
    { id: 'a1', label: 'Metadados', children: [] },
    { id: 'a2', label: 'Web', children: [] },
  ],
}
const TREE: Category[] = [ARTICLES, { id: 'l', label: 'Livros', children: [] }]

describe('CategoryTree', () => {
  it('inserts at a position, clamping past the end', () => {
    const node = { id: 'n', label: 'Novo', children: [] }

    const first = CategoryTree.insertAt(TREE, 'a', node, 0)
    expect(first.tree[0]?.children.map((c) => c.id)).toEqual(['n', 'a1', 'a2'])

    const last = CategoryTree.insertAt(TREE, null, node, 99)
    expect(last.tree.map((c) => c.id)).toEqual(['a', 'l', 'n'])

    expect(CategoryTree.insertAt(TREE, 'x', node).inserted).toBe(false)
    expect(TREE[0]?.children).toHaveLength(2)
  })

  it('finds the children and the parent id', () => {
    expect(CategoryTree.children(TREE, 'a').map((c) => c.id)).toEqual([
      'a1',
      'a2',
    ])
    expect(CategoryTree.children(TREE, null)).toHaveLength(2)
    expect(CategoryTree.children(TREE, 'x')).toEqual([])
    expect(CategoryTree.parentId(TREE, 'a2')).toBe('a')
    expect(CategoryTree.parentId(TREE, 'l')).toBeNull()
    expect(CategoryTree.parentId(TREE, 'x')).toBeUndefined()
  })

  it('carries the stored folder permissions and drops the sent ones', () => {
    const view = { kind: 'GROUP' as const, group: 'g1' }
    const stored: Category[] = [
      { ...ARTICLES, permissions: { VIEW_ROW: view } },
    ]
    const sent: Category[] = [
      {
        ...ARTICLES,
        label: 'Artigos 2',
        permissions: { VIEW_ROW: null },
        children: [
          {
            id: 'a1',
            label: 'Metadados',
            children: [],
            permissions: { UPDATE_ROW: view },
          },
        ],
      },
    ]

    const tree = CategoryTree.carryPermissions(sent, stored)

    expect(tree[0]).toMatchObject({
      label: 'Artigos 2',
      permissions: { VIEW_ROW: view },
    })
    expect(tree[0]?.children[0]?.permissions).toBeUndefined()
  })

  it('clones a subtree with new ids', () => {
    let next = 0
    const copy = CategoryTree.clone(ARTICLES, () => `c${++next}`)

    expect(copy.id).toBe('c1')
    expect(copy.children.map((c) => c.id)).toEqual(['c2', 'c3'])
    expect(copy.children.map((c) => c.label)).toEqual(['Metadados', 'Web'])
  })
})
