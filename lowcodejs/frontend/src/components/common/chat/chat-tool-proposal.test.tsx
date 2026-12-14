// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ToolProposal } from '#/hooks/use-chat-socket'

import { ChatToolProposals } from './chat-tool-proposal'

const PROPOSAL: ToolProposal = {
  id: 'p-1',
  name: 'rows_create',
  title: 'Create row',
  description: 'Creates a row in the table.',
  args: { tableSlug: 'clientes', data: { nome: 'Ana' } },
  destructive: false,
  expiresInSeconds: 120,
  deciding: false,
}

describe('ChatToolProposals', () => {
  it('keeps the aria-live region mounted even with no proposal', () => {
    const { container } = render(
      <ChatToolProposals
        proposals={[]}
        onDecide={vi.fn()}
      />,
    )

    const region = container.querySelector('[aria-live="polite"]')
    expect(region).not.toBeNull()
    expect(region?.childElementCount).toBe(0)
  })

  it('shows what the assistant wants to change, argument by argument', () => {
    render(
      <ChatToolProposals
        proposals={[PROPOSAL]}
        onDecide={vi.fn()}
      />,
    )

    const card = screen.getByRole('group', {
      name: 'O assistente quer executar: Create row',
    })
    expect(card.textContent).toContain('Creates a row in the table.')
    expect(card.textContent).toContain('tableSlug')
    expect(card.textContent).toContain('"clientes"')
    expect(card.textContent).toContain('{"nome":"Ana"}')
    expect(screen.queryByText('Pode apagar dados')).toBeNull()
  })

  it('flags a destructive proposal', () => {
    render(
      <ChatToolProposals
        proposals={[{ ...PROPOSAL, destructive: true }]}
        onDecide={vi.fn()}
      />,
    )

    expect(screen.getByText('Pode apagar dados')).not.toBeNull()
  })

  it('sends approve and reject for that proposal', () => {
    const onDecide = vi.fn()
    render(
      <ChatToolProposals
        proposals={[PROPOSAL]}
        onDecide={onDecide}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))

    expect(onDecide).toHaveBeenNthCalledWith(1, 'p-1', 'approve')
    expect(onDecide).toHaveBeenNthCalledWith(2, 'p-1', 'reject')
  })

  it('disables both buttons once the decision was sent', () => {
    render(
      <ChatToolProposals
        proposals={[{ ...PROPOSAL, deciding: true }]}
        onDecide={vi.fn()}
      />,
    )

    expect(
      screen.getByRole('button', { name: 'Aprovar' }).hasAttribute('disabled'),
    ).toBe(true)
    expect(
      screen.getByRole('button', { name: 'Recusar' }).hasAttribute('disabled'),
    ).toBe(true)
  })
})
