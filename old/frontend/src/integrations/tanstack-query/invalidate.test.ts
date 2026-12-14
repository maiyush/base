// @vitest-environment jsdom
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { createElement } from 'react'
import type React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'

import { invalidateResources, useInvalidate } from './invalidate'

describe('invalidateResources', () => {
  it('invalidates every family of every resource', async () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')

    await invalidateResources(client, [['tables'], ['menus']])

    expect(spy).toHaveBeenCalledWith(
      { queryKey: queryKeys.tables.all },
      undefined,
    )
    expect(spy).toHaveBeenCalledWith(
      { queryKey: queryKeys.menus.all },
      undefined,
    )
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('scopes a parameterised target to its instance', async () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')

    await invalidateResources(client, [
      ['rows', 'clients'],
      ['groupRows', 'clients', 'row-1', 'contacts'],
    ])

    expect(spy).toHaveBeenCalledWith(
      { queryKey: queryKeys.rows.all('clients') },
      undefined,
    )
    expect(spy).toHaveBeenCalledWith(
      { queryKey: queryKeys.groupRows.lists('clients', 'row-1', 'contacts') },
      undefined,
    )
    expect(spy).toHaveBeenCalledWith(
      { queryKey: queryKeys.rows.detail('clients', 'row-1') },
      undefined,
    )
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it('leaves the rows of another table alone', async () => {
    const client = new QueryClient()
    const own = queryKeys.rows.list('clients', {})
    const other = queryKeys.rows.list('orders', {})
    client.setQueryData(own, 1)
    client.setQueryData(other, 1)

    await invalidateResources(client, [['rows', 'clients']])

    expect(client.getQueryState(own)?.isInvalidated).toBe(true)
    expect(client.getQueryState(other)?.isInvalidated).toBe(false)
  })

  it('keeps the filters and passes the options through', async () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')

    await invalidateResources(client, [['passwordChannels']], {
      cancelRefetch: false,
    })

    expect(spy).toHaveBeenCalledWith(
      { queryKey: queryKeys.passwords.channels(), exact: true },
      { cancelRefetch: false },
    )
  })

  it('resolves only after the refetch of an active query', async () => {
    const client = new QueryClient()
    const queryKey = [...queryKeys.tables.all, 'probe']
    let calls = 0
    const observer = new QueryObserver(client, {
      queryKey,
      queryFn: (): Promise<number> => {
        calls += 1
        return Promise.resolve(calls)
      },
    })
    const unsubscribe = observer.subscribe((): void => undefined)
    // The first fetch has to settle, not only start: while it runs without
    // data, `refetchQueries` reuses it instead of cancelling it, and the
    // invalidation would resolve with the first result.
    await vi.waitFor(() => {
      expect(calls).toBe(1)
      expect(client.getQueryData(queryKey)).toBe(1)
    })

    await invalidateResources(client, [['tables']])

    expect(client.getQueryData(queryKey)).toBe(2)
    unsubscribe()
  })
})

describe('useInvalidate', () => {
  it('uses the client in context', async () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const wrapper = ({
      children,
    }: {
      children: React.ReactNode
    }): React.JSX.Element =>
      createElement(QueryClientProvider, { client }, children)

    const { result } = renderHook(() => useInvalidate(), { wrapper })
    await result.current([['bpm']])

    expect(spy).toHaveBeenCalledWith({ queryKey: queryKeys.bpm.all }, undefined)
  })
})
