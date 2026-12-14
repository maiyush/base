// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { TreeNode } from '#/lib/tree-nodes'

import { TreeList } from './tree-list'

const data: Array<TreeNode> = [
  {
    id: 'a',
    label: 'Alimentos',
    children: [{ id: 'a1', label: 'Frutas' }],
  },
  { id: 'b', label: 'Bebidas' },
]

describe('TreeList', () => {
  it('exposes tree and treeitem with aria-selected and aria-expanded', () => {
    render(
      <TreeList
        aria-label="Categoria"
        data={data}
        selectedIds={['b']}
      />,
    )

    expect(screen.getByRole('tree', { name: 'Categoria' })).toBeTruthy()
    const food = screen.getByRole('treeitem', { name: 'Alimentos' })
    const drinks = screen.getByRole('treeitem', { name: 'Bebidas' })
    expect(screen.getAllByRole('treeitem')).toHaveLength(2)
    expect(food.getAttribute('aria-expanded')).toBe('false')
    expect(drinks.getAttribute('aria-selected')).toBe('true')
    // A single Tab stop: the selected item's.
    expect(drinks.tabIndex).toBe(0)
    expect(food.tabIndex).toBe(-1)
  })

  it('ArrowRight opens the node and Enter selects', async () => {
    const user = userEvent.setup()
    const onSelectionChange = vi.fn()
    render(
      <TreeList
        data={data}
        onSelectionChange={onSelectionChange}
      />,
    )

    screen.getByRole('treeitem', { name: 'Alimentos' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getAllByRole('treeitem')).toHaveLength(3)

    screen.getByRole('treeitem', { name: 'Frutas' }).focus()
    await user.keyboard('{Enter}')
    expect(onSelectionChange).toHaveBeenCalledWith(
      ['a1'],
      [data[0]?.children?.[0]],
    )
  })
})
