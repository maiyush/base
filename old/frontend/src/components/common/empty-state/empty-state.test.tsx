import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  EmptyState,
  EmptyStateAction,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
} from './empty-state'

describe('EmptyState', () => {
  it('renders title, description and action under the reason', () => {
    const html = renderToStaticMarkup(
      <EmptyState reason="no-match">
        <EmptyStateTitle>Nada encontrado</EmptyStateTitle>
        <EmptyStateDescription>Tente outro termo.</EmptyStateDescription>
        <EmptyStateActions>
          <EmptyStateAction>Limpar filtros</EmptyStateAction>
        </EmptyStateActions>
      </EmptyState>,
    )
    expect(html).toContain('data-slot="empty-state"')
    expect(html).toContain('data-reason="no-match"')
    expect(html).toContain('Nada encontrado')
    expect(html).toContain('Tente outro termo.')
    expect(html).toContain('Limpar filtros')
  })

  it('defaults to the first-use reason', () => {
    const html = renderToStaticMarkup(
      <EmptyState>
        <EmptyStateTitle>Nenhum registro ainda</EmptyStateTitle>
      </EmptyState>,
    )
    expect(html).toContain('data-reason="first-use"')
  })
})
