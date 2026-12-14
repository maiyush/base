// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import * as React from 'react'
import { describe, expect, it } from 'vitest'

import { rowsQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { makeRow } from '#/lib/test-factories'
import type {
  Paginated,
  RowRawFilters,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { useRowListCache } from './-use-row-list-cache'
import type { RowListCache } from './-use-row-list-cache'

const SLUG = 'agenda'
const PARAMS: RowRawFilters = { page: 1, perPage: 20 }
const KEY = rowsQueryOptions(SLUG, PARAMS).queryKey

const first = { ...makeRow({ titulo: 'A' }), _id: 'r1' }
const second = { ...makeRow({ titulo: 'B' }), _id: 'r2' }

function page(
  rows: Array<WorkspaceRowShowResponse>,
): Paginated<WorkspaceRowShowResponse> {
  return {
    data: rows,
    meta: {
      total: rows.length,
      perPage: 20,
      page: 1,
      lastPage: 1,
      firstPage: 1,
    },
  }
}

function mount(client: QueryClient): RowListCache {
  return renderHook(() => useRowListCache(SLUG, PARAMS), {
    wrapper: ({ children }: { readonly children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  }).result.current
}

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

describe('useRowListCache', () => {
  it('writes the rows into the list cache the route reads', async () => {
    const client = newClient()
    client.setQueryData(KEY, page([first]))
    const cache = mount(client)

    await cache.setRows((rows) => [...rows, second])

    expect(client.getQueryData(KEY)?.data).toEqual([first, second])
  })

  it('does nothing while the list is not in the cache', async () => {
    const client = newClient()
    const cache = mount(client)

    await cache.setRows((rows) => [...rows, second])

    expect(client.getQueryData(KEY)).toBeUndefined()
  })

  it('cancels an in-flight refetch so it does not bring old rows back', async () => {
    const client = newClient()
    client.setQueryData(KEY, page([first]))
    const cache = mount(client)

    // A refetch that left before the write and would land after it.
    let land: (value: Paginated<WorkspaceRowShowResponse>) => void = () =>
      undefined
    const refetch = client.fetchQuery({
      queryKey: KEY,
      queryFn: () =>
        new Promise<Paginated<WorkspaceRowShowResponse>>((resolve) => {
          land = resolve
        }),
      staleTime: 0,
    })

    await cache.setRows((rows) => [...rows, second])
    land(page([first]))
    try {
      await refetch
    } catch {
      // Cancelled by the write: that is the point.
    }

    expect(client.getQueryData(KEY)?.data).toEqual([first, second])
  })

  it('applies optimistically and restores the snapshot on failure', async () => {
    const client = newClient()
    const before = page([first, second])
    client.setQueryData(KEY, before)
    const cache = mount(client)

    const snapshot = await cache.applyOptimistic((rows) =>
      rows.map((row) => ({ ...row, titulo: 'moved' })),
    )
    expect(client.getQueryData(KEY)?.data.map((row) => row.titulo)).toEqual([
      'moved',
      'moved',
    ])

    cache.restore(snapshot)
    expect(client.getQueryData(KEY)).toEqual(before)
  })

  it('replaces the saved row in every list of the table, not only this one', async () => {
    const client = newClient()
    const otherKey = rowsQueryOptions(SLUG, { page: 1, perPage: 100 }).queryKey
    const otherTable = rowsQueryOptions('outra', PARAMS).queryKey
    client.setQueryData(KEY, page([first, second]))
    client.setQueryData(otherKey, page([second]))
    client.setQueryData(otherTable, page([second]))
    const cache = mount(client)
    const saved = { ...second, titulo: 'saved' }

    await cache.replaceInAllLists(saved)

    expect(client.getQueryData(KEY)?.data).toEqual([first, saved])
    expect(client.getQueryData(otherKey)?.data).toEqual([saved])
    // Another table keeps its rows; a list without the row does not gain it.
    expect(client.getQueryData(otherTable)?.data).toEqual([second])
  })

  it('leaves a list that does not hold the row untouched', async () => {
    const client = newClient()
    const before = page([first])
    client.setQueryData(KEY, before)
    const cache = mount(client)

    await cache.replaceInAllLists({ ...second, titulo: 'saved' })

    expect(client.getQueryData(KEY)).toBe(before)
  })
})
