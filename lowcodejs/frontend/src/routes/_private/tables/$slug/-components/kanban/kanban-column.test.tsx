// @vitest-environment jsdom
import { DragDropProvider } from '@dnd-kit/react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { m } from '#/paraglide/messages.js'

import { KanbanColumn } from './kanban-column'

const LONG_LABEL = 'Homologar (Desenvolvimento e Testes de Integração)'

function renderColumn(label: string): void {
  render(
    <DragDropProvider>
      <KanbanColumn
        option={{ id: 'lista-1', label, color: '#f59e0b' }}
        index={0}
        columnCount={2}
        onMove={vi.fn()}
        count={128}
        sortFieldOptions={[]}
        onUpdate={vi.fn()}
        onTransfer={vi.fn()}
      >
        <div />
      </KanbanColumn>
    </DragDropProvider>,
  )
}

// Layout (one line with "…", count and actions never over the name, cards inside the
// column) is measured in the browser: e2e/views-kanban.spec.ts, VIEW-KANBAN-06. jsdom
// computes no layout, so here only what the user reads and reaches.
describe('KanbanColumn header', () => {
  afterEach(cleanup)

  it('offers the full list name as a tooltip, for when the header cuts it', () => {
    renderColumn(LONG_LABEL)

    expect(screen.getByTitle(LONG_LABEL).textContent).toBe(LONG_LABEL)
  })

  it('shows the card count and the list actions next to a long name', () => {
    renderColumn(LONG_LABEL)

    expect(screen.getByText('128')).toBeTruthy()
    expect(
      screen.getByRole('button', {
        name: m.views_kanban_column_actions_list({ label: LONG_LABEL }),
      }),
    ).toBeTruthy()
  })
})
