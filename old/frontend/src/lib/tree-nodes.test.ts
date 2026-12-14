import { describe, expect, it } from 'vitest'

import { moveNode, moveNodeByStep, siblingsOf } from './tree-nodes'

type Node = { id: string; children?: Array<Node> }

const tree: Array<Node> = [
  { id: 'a', children: [{ id: 'a1' }, { id: 'a2' }] },
  { id: 'b' },
]

const ids = (nodes: Array<Node>): Array<unknown> =>
  nodes.map((node) => [node.id, ids(node.children ?? [])])

describe('moveNode', () => {
  it('reorders among siblings', () => {
    const next = moveNode(tree, {
      activeId: 'a2',
      overId: 'a1',
      activeParentId: 'a',
      overParentId: 'a',
      mode: 'before',
    })
    expect(next && ids(next)).toEqual([
      [
        'a',
        [
          ['a2', []],
          ['a1', []],
        ],
      ],
      ['b', []],
    ])
  })

  it('nests at the end of the target children', () => {
    const next = moveNode(tree, {
      activeId: 'b',
      overId: 'a',
      activeParentId: null,
      overParentId: null,
      mode: 'nest',
    })
    expect(next && ids(next)).toEqual([
      [
        'a',
        [
          ['a1', []],
          ['a2', []],
          ['b', []],
        ],
      ],
    ])
  })

  it('does not drop the node inside its own branch', () => {
    expect(
      moveNode(tree, {
        activeId: 'a',
        overId: 'a1',
        activeParentId: null,
        overParentId: 'a',
        mode: 'after',
      }),
    ).toBeNull()
  })
})

describe('moveNodeByStep', () => {
  it('swaps the node with the sibling above or below, in the same branch', () => {
    const up = moveNodeByStep(tree, 'a2', -1)
    expect(up && ids(up)).toEqual([
      [
        'a',
        [
          ['a2', []],
          ['a1', []],
        ],
      ],
      ['b', []],
    ])
    const down = moveNodeByStep(tree, 'a', 1)
    expect(down && ids(down)).toEqual([
      ['b', []],
      [
        'a',
        [
          ['a1', []],
          ['a2', []],
        ],
      ],
    ])
  })

  it('at the edge of the list, or without the node, nothing changes', () => {
    expect(moveNodeByStep(tree, 'a1', -1)).toBeNull()
    expect(moveNodeByStep(tree, 'b', 1)).toBeNull()
    expect(moveNodeByStep(tree, 'z', 1)).toBeNull()
  })
})

describe('siblingsOf', () => {
  it('finds the sibling list and the parent, at the root and in a branch', () => {
    expect(siblingsOf(tree, 'b')?.parentId).toBeNull()
    expect(siblingsOf(tree, 'a2')?.parentId).toBe('a')
    expect(siblingsOf(tree, 'z')).toBeNull()
  })
})
