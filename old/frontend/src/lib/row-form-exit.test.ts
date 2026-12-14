import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'

import { leaveRowForm } from './row-form-exit'

/**
 * Saving the edit of a record made its GET go out twice. Leaving the
 * form invalidated the record with the edit screen mounted and only then
 * navigated; the observer leaving on the way aborted the in-flight GET (the
 * `queryFn` consumes the `signal`) and the one mounting on the other side refetched.
 */

const SLUG = 'clientes'
const ROW_ID = 'r1'

type Calls = { started: number; aborted: number }

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** The record GET, counting how many went out and how many were aborted. */
function countingFetch(
  calls: Calls,
): (context: { signal: AbortSignal }) => Promise<{ _id: string }> {
  return async ({ signal }) => {
    calls.started += 1
    signal.addEventListener('abort', () => {
      calls.aborted += 1
    })
    await sleep(5)
    return { _id: ROW_ID }
  }
}

function setup(): {
  queryClient: QueryClient
  calls: Calls
  options: ConstructorParameters<typeof QueryObserver>[1]
} {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  })
  const calls: Calls = { started: 0, aborted: 0 }
  const options = {
    queryKey: queryKeys.rows.detail(SLUG, ROW_ID),
    queryFn: countingFetch(calls),
  }
  return { queryClient, calls, options }
}

/** A mounted observer, like the record screen `useQuery`. */
function mount(
  queryClient: QueryClient,
  options: ConstructorParameters<typeof QueryObserver>[1],
): () => void {
  return new QueryObserver(queryClient, options).subscribe(() => undefined)
}

describe('leaveRowForm', () => {
  it('with the observer swapping on navigation, the record GET goes out once', async () => {
    const { queryClient, calls, options } = setup()
    await queryClient.fetchQuery(options)
    calls.started = 0

    let unmountEdit = mount(queryClient, options)
    let unmountView = (): void => undefined

    await leaveRowForm({
      queryClient,
      slug: SLUG,
      rowId: ROW_ID,
      back: () => {
        unmountEdit()
        unmountView = mount(queryClient, options)
      },
    })
    await sleep(20)

    expect(calls).toEqual({ started: 1, aborted: 0 })
    unmountView()

    // The old order, for the record: invalidating with the edit mounted and navigating
    // afterwards aborts the in-flight GET and another goes out.
    const old = setup()
    await old.queryClient.fetchQuery(old.options)
    old.calls.started = 0
    unmountEdit = mount(old.queryClient, old.options)
    void old.queryClient.invalidateQueries({
      queryKey: queryKeys.rows.detail(SLUG, ROW_ID),
    })
    unmountEdit()
    unmountView = mount(old.queryClient, old.options)
    await sleep(20)
    expect(old.calls).toEqual({ started: 2, aborted: 1 })
    unmountView()
  })

  it('with the same observer from edit to view, one GET', async () => {
    const { queryClient, calls, options } = setup()
    await queryClient.fetchQuery(options)
    calls.started = 0

    const unmount = mount(queryClient, options)
    await leaveRowForm({
      queryClient,
      slug: SLUG,
      rowId: ROW_ID,
      back: async () => {
        await sleep(1)
      },
    })
    await sleep(20)

    expect(calls).toEqual({ started: 1, aborted: 0 })
    expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(
      false,
    )
    unmount()
  })

  it('reuses a GET already in flight instead of canceling and refetching', async () => {
    const { queryClient, calls, options } = setup()
    await queryClient.fetchQuery(options)
    calls.started = 0

    const unmount = mount(queryClient, options)
    void queryClient.refetchQueries({ queryKey: options.queryKey })
    await leaveRowForm({ queryClient, slug: SLUG, rowId: ROW_ID })
    await sleep(20)

    expect(calls).toEqual({ started: 1, aborted: 0 })
    unmount()
  })

  it('back to the list, without an observer, the record only goes stale', async () => {
    const { queryClient, calls, options } = setup()
    await queryClient.fetchQuery(options)
    calls.started = 0

    const unmountEdit = mount(queryClient, options)
    await leaveRowForm({
      queryClient,
      slug: SLUG,
      rowId: ROW_ID,
      back: unmountEdit,
    })
    await sleep(20)

    expect(calls.started).toBe(0)
    expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(
      true,
    )
  })

  it('invalidates the table list', async () => {
    const { queryClient } = setup()
    const listKey = queryKeys.rows.list(SLUG, { page: 1 })
    await queryClient.fetchQuery({
      queryKey: listKey,
      queryFn: () => Promise.resolve({ data: [] }),
    })

    await leaveRowForm({ queryClient, slug: SLUG, rowId: null })

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
  })
})
