// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { useForm } from 'react-hook-form'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { KanbanEditTarget } from '#/lib/kanban-helpers'
import type { RowValues } from '#/lib/table'
import { makeField, makeRow } from '#/lib/test-factories'

import { KanbanRowQuickSummary } from './kanban-row-quick-summary'

// The cells and the editor have their own dependencies (user search, datepicker);
// what is under test here is the gesture: clicking the value opens the editor in place.
vi.mock('../table-cells/table-row-user-cell', () => ({
  TableRowUserCell: (): React.JSX.Element => <span>valor-membros</span>,
}))
vi.mock('../table-cells/table-row-date-cell', () => ({
  TableRowDateCell: (): React.JSX.Element => <span>valor-data</span>,
}))
vi.mock('./kanban-row-quick-actions', () => ({
  KanbanQuickFieldEditor: ({
    target,
  }: {
    readonly target: string
  }): React.JSX.Element => (
    <form data-slot="kanban-quick-editor">{target}</form>
  ),
}))

const fields = {
  members: makeField({ slug: 'membros' }),
  startDate: makeField({ slug: 'data-de-inicio' }),
  dueDate: makeField({ slug: 'data-de-vencimento' }),
}

function Harness({
  initial = null,
  onChange,
  summaryFields = fields,
}: {
  readonly initial?: KanbanEditTarget | null
  readonly onChange?: (value: KanbanEditTarget | null) => void
  readonly summaryFields?: Partial<typeof fields>
}): React.JSX.Element {
  const [target, setTarget] = React.useState<KanbanEditTarget | null>(initial)
  const form = useForm<RowValues>()
  return (
    <KanbanRowQuickSummary
      row={makeRow()}
      fields={summaryFields}
      editTarget={target}
      setEditTarget={(value) => {
        onChange?.(value)
        setTarget(value)
      }}
      form={form}
      onValid={vi.fn()}
      tableSlug="tarefas"
    />
  )
}

afterEach(cleanup)

describe('KanbanRowQuickSummary', () => {
  it('opens each field editor when clicking the value, in its place', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    fireEvent.click(screen.getByRole('button', { name: 'Editar membros' }))
    expect(onChange).toHaveBeenLastCalledWith('members')
    expect(
      document.querySelector('[data-slot="kanban-quick-editor"]'),
    ).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar membros' })).toBeNull()

    fireEvent.click(
      screen.getByRole('button', { name: 'Editar data de início' }),
    )
    expect(onChange).toHaveBeenLastCalledWith('start')

    fireEvent.click(
      screen.getByRole('button', { name: 'Editar data de vencimento' }),
    )
    expect(onChange).toHaveBeenLastCalledWith('due')
  })

  it('opens by keyboard, like the description', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    const trigger = screen.getByRole('button', {
      name: 'Editar data de início',
    })
    fireEvent.keyDown(trigger, { key: 'Enter' })

    expect(onChange).toHaveBeenCalledWith('start')
  })

  it('shows the editor and hides the value and the title of the open field', () => {
    render(<Harness initial="due" />)

    expect(
      document.querySelector('[data-slot="kanban-quick-editor"]')?.textContent,
    ).toBe('due')
    expect(screen.queryByText('Data de vencimento')).toBeNull()
    // The other fields stay as clickable values.
    expect(screen.getByRole('button', { name: 'Editar membros' })).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Editar data de início' }),
    ).toBeTruthy()
  })

  it('only shows the fields the board has', () => {
    render(<Harness summaryFields={{ members: fields.members }} />)

    expect(screen.getByRole('button', { name: 'Editar membros' })).toBeTruthy()
    expect(screen.queryByText('Data de início')).toBeNull()
  })
})
