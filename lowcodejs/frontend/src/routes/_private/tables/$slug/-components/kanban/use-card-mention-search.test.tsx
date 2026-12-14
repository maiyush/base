// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as HttpModule from '#/integrations/tanstack-query/http'

const requestMock = vi.fn()

vi.mock('#/integrations/tanstack-query/http', async () => {
  const actual = await vi.importActual<typeof HttpModule>(
    '#/integrations/tanstack-query/http',
  )
  return { ...actual, request: requestMock }
})

const { useCardMentionSearch } = await import('./use-card-mention-search')

/** The card `@` read the whole workspace through `/users/lookup`. */
describe('useCardMentionSearch', () => {
  beforeEach(() => {
    requestMock.mockReset()
    requestMock.mockResolvedValue({
      data: [{ _id: 'u1', name: 'Ana' }],
      meta: { total: 1, page: 1, perPage: 10, lastPage: 1, firstPage: 1 },
    })
  })

  it('searches only who reads the card, through the row route', async () => {
    const client = new QueryClient()
    const { result } = renderHook(
      () => useCardMentionSearch('quadro', 'card-1'),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    )

    const page = await result.current.resolvePage(' ana ', 1)

    expect(requestMock.mock.calls[0]?.[0]).toBe(
      '/tables/quadro/rows/card-1/mention-candidates?page=1&perPage=10&search=ana',
    )
    expect(page).toEqual({
      items: [{ id: 'u1', label: 'Ana' }],
      hasMore: false,
    })
  })
})
