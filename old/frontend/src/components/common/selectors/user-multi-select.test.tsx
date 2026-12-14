// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type * as HttpModule from '#/integrations/tanstack-query/http'

vi.mock('#/integrations/tanstack-query/http', async () => {
  const actual = await vi.importActual<typeof HttpModule>(
    '#/integrations/tanstack-query/http',
  )
  return {
    ...actual,
    request: vi.fn().mockResolvedValue({
      data: [],
      meta: { total: 0, page: 1, perPage: 20, lastPage: 1, firstPage: 1 },
    }),
  }
})

const { UserMultiSelect } = await import('./user-multi-select')

/** Auditoria 2026-10-26: Enter na busca de Convidados salvava a tabela. */
describe('UserMultiSelect', () => {
  it('Enter na busca não envia o formulário em volta', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <QueryClientProvider client={new QueryClient()}>
        <form onSubmit={onSubmit}>
          <UserMultiSelect id="guests" />
          <button type="submit">Salvar</button>
        </form>
      </QueryClientProvider>,
    )

    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'ana' } })
    const allowed = fireEvent.keyDown(input, { key: 'Enter' })

    expect(allowed).toBe(false)
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
