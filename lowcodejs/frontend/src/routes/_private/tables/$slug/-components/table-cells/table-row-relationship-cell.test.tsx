// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { FIELD_TYPE } from '#/lib/entity'
import { makeField, makeRow } from '#/lib/test-factories'
import { WORKSPACE_COOKIE } from '#/lib/workspace-cookie'

import { TableRowRelationshipCell } from './table-row-relationship-cell'

const field = makeField({
  slug: 'cliente',
  type: FIELD_TYPE.RELATIONSHIP,
  relationship: {
    table: { _id: 'table-clientes', slug: 'clientes' },
    field: { _id: 'field-nome', slug: 'nome' },
    order: 'asc',
  },
})

const row = makeRow({ cliente: [makeRow({ _id: 'r1', nome: 'Ana' })] })

function renderLinkHref(): string | null {
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false, retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <TableRowRelationshipCell
        field={field}
        row={row}
      />
    </QueryClientProvider>,
  )
  return screen.getByRole('link', { name: /Ana/ }).getAttribute('href')
}

afterEach(() => {
  document.cookie = `${WORKSPACE_COOKIE}=; max-age=0; path=/`
})

/**
 * The related row opens in a new tab: without the `/w/<workspace>` prefix the
 * link lands on the installation plane when opened outside the active
 * workspace, and the API answers `TABLE_NOT_FOUND`.
 */
describe('TableRowRelationshipCell', () => {
  it('prefixes the related row link with the active workspace', () => {
    document.cookie = `${WORKSPACE_COOKIE}=vendas; path=/`
    expect(renderLinkHref()).toBe('/w/vendas/tables/clientes/row/r1')
  })

  it('keeps the plain path on the installation plane', () => {
    expect(renderLinkHref()).toBe('/tables/clientes/row/r1')
  })
})
