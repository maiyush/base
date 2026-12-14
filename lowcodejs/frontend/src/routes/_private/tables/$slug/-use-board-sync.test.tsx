// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { textOf } from '#/lib/text-of'
import type { RowRawFilters } from '@lowcodejs/shared'

import { BOARD_SYNC_INTERVAL_MS, useBoardSync } from './-use-board-sync'

const PARAMS: RowRawFilters = { page: 1, perPage: 100 }

const requested: Array<string> = []

function mount(paused: boolean): void {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  renderHook(() => useBoardSync('quadro', PARAMS, paused), {
    wrapper: ({ children }: { readonly children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  requested.length = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    requested.push(textOf(input))
    return Promise.resolve(
      new Response(JSON.stringify({ data: [], meta: {} }), {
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

describe('useBoardSync', () => {
  it('polls the board list, so changes from another user or tab show up', async () => {
    mount(false)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(requested).toHaveLength(1)

    await act(() => vi.advanceTimersByTimeAsync(BOARD_SYNC_INTERVAL_MS))
    expect(requested).toHaveLength(2)
  })

  it('does not poll while paused (a card being dragged)', async () => {
    mount(true)
    await act(() => vi.advanceTimersByTimeAsync(0))
    await act(() => vi.advanceTimersByTimeAsync(BOARD_SYNC_INTERVAL_MS * 2))
    expect(requested).toHaveLength(1)
  })
})
