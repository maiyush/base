import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as HttpModule from '#/integrations/tanstack-query/http'

const requestMock = vi.fn()

vi.mock('#/integrations/tanstack-query/http', async () => {
  const actual = await vi.importActual<typeof HttpModule>(
    '#/integrations/tanstack-query/http',
  )
  return { ...actual, request: requestMock }
})

const { resolveUserMentionPage } = await import('./use-user-mention-search')

/**
 * VIEW-FORUM-01a: the @ mention read `/users/paginated`, which requires
 * MANAGE_USERS, and a regular user got 403 when typing in the forum.
 */
describe('resolveUserMentionPage', () => {
  beforeEach(() => {
    requestMock.mockReset()
    requestMock.mockResolvedValue({
      data: [{ _id: 'u1', name: 'Ana' }],
      meta: { total: 11, page: 1, perPage: 10, lastPage: 2, firstPage: 1 },
    })
  })

  it('searches through the lookup and builds the item without email', async () => {
    const page = await resolveUserMentionPage(new QueryClient(), ' ana ', 1)

    expect(requestMock.mock.calls[0]?.[0]).toBe(
      '/users/lookup?page=1&perPage=10&search=ana',
    )
    expect(page).toEqual({
      items: [{ id: 'u1', label: 'Ana' }],
      hasMore: true,
    })
  })

  it('without a term it does not send search', async () => {
    await resolveUserMentionPage(new QueryClient(), '   ', 1)

    expect(requestMock.mock.calls[0]?.[0]).toBe(
      '/users/lookup?page=1&perPage=10',
    )
  })
})
