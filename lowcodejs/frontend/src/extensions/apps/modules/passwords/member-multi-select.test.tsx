// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import type * as HttpModule from '#/integrations/tanstack-query/http'
import { makeUser } from '#/lib/test-factories'

vi.mock('#/integrations/tanstack-query/http', async () => {
  const actual = await vi.importActual<typeof HttpModule>(
    '#/integrations/tanstack-query/http',
  )
  return { ...actual, request: vi.fn().mockResolvedValue({ data: [] }) }
})

const { MemberMultiSelect } = await import('./member-multi-select')

/**
 * The saved members are derived on render, not copied into the cache by an
 * effect (_standards/frontend.md §2): the first render, the server one
 * included, already shows their chips.
 */
describe('MemberMultiSelect', () => {
  it('shows the saved members on the first render', () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <MemberMultiSelect
          value={['u1']}
          onChange={vi.fn()}
          initialUsers={[makeUser({ _id: 'u1', name: 'Ana Souza' })]}
        />
      </QueryClientProvider>,
    )
    expect(html).toContain('Ana Souza')
  })
})
