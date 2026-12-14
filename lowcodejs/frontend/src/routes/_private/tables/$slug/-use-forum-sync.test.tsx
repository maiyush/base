// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { makeRow } from '#/lib/test-factories'
import { textOf } from '#/lib/text-of'
import type { RowRawFilters, WorkspaceRowShowResponse } from '@lowcodejs/shared'

import { FORUM_SYNC_INTERVAL_MS, useForumSync } from './-use-forum-sync'

const PARAMS: RowRawFilters = { page: 1, perPage: 20 }

const requested: Array<string> = []
const channel: WorkspaceRowShowResponse = {
  ...makeRow({ canal: 'Geral' }),
  _id: 'c1',
}

function mount(activeRowId: string | null): {
  readonly result: { readonly current: WorkspaceRowShowResponse | undefined }
  readonly unmount: () => void
} {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderHook(() => useForumSync('forum', PARAMS, activeRowId), {
    wrapper: ({ children }: { readonly children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
}

function count(fragment: string): number {
  return requested.filter((url) => url.includes(fragment)).length
}

beforeEach(() => {
  vi.useFakeTimers()
  requested.length = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = textOf(input)
    requested.push(url)
    let body: unknown = { data: [channel], meta: {} }
    if (url.includes('/rows/c1')) body = channel
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('useForumSync', () => {
  it('fetches on mount and polls the list and the active channel by refetchInterval', async () => {
    const { result } = mount('c1')
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(count('/rows/paginated')).toBe(1)
    expect(count('/rows/c1')).toBe(1)
    expect(result.current).toEqual(channel)

    await act(() => vi.advanceTimersByTimeAsync(FORUM_SYNC_INTERVAL_MS))
    expect(count('/rows/paginated')).toBe(2)
    expect(count('/rows/c1')).toBe(2)

    await act(() => vi.advanceTimersByTimeAsync(FORUM_SYNC_INTERVAL_MS))
    expect(count('/rows/paginated')).toBe(3)
    expect(count('/rows/c1')).toBe(3)
  })

  it('does not poll a channel when none is active', async () => {
    const { result } = mount(null)
    await act(() => vi.advanceTimersByTimeAsync(FORUM_SYNC_INTERVAL_MS * 2))
    expect(count('/rows/paginated')).toBe(3)
    expect(count('/rows/c')).toBe(0)
    expect(result.current).toBeUndefined()
  })

  it('stops polling on unmount', async () => {
    const { unmount } = mount('c1')
    await act(() => vi.advanceTimersByTimeAsync(0))
    unmount()
    await act(() => vi.advanceTimersByTimeAsync(FORUM_SYNC_INTERVAL_MS * 3))
    expect(count('/rows/paginated')).toBe(1)
    expect(count('/rows/c1')).toBe(1)
  })
})
