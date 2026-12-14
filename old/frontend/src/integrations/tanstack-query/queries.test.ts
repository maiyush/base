import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as HttpModule from './http'

const requestMock = vi.fn<(path: string, init?: unknown) => Promise<unknown>>()

vi.mock('./http', async () => {
  const actual = await vi.importActual<typeof HttpModule>('./http')
  return { ...actual, request: requestMock }
})

const { rowQueryOptions } = await import('./queries/row')
const { tableQueryOptions } = await import('./queries/table')
const { userQueryOptions, userLookupQueryOptions, usersLookupQueryOptions } =
  await import('./queries/user')

/**
 * FE-07: the API path was built by concatenating the raw value. A `slug` or an
 * id with `/`, `?` or `..` stopped being a segment and started changing the route
 * the request reaches.
 */
describe('query paths', () => {
  beforeEach(() => {
    requestMock.mockReset()
    requestMock.mockResolvedValue(null)
  })

  async function pathOf(options: {
    queryFn?: unknown
  }): Promise<string | undefined> {
    if (typeof options.queryFn !== 'function') return undefined
    const pending: unknown = Reflect.apply(options.queryFn, undefined, [
      { signal: undefined },
    ])
    await pending
    return requestMock.mock.calls[0]?.[0]
  }

  it('encodes the user id', async () => {
    expect(await pathOf(userQueryOptions('../../admin'))).toBe(
      '/users/..%2F..%2Fadmin',
    )
  })

  it('encodes the user lookup id', async () => {
    expect(await pathOf(userLookupQueryOptions('../../admin'))).toBe(
      '/users/lookup/..%2F..%2Fadmin',
    )
  })

  // VIEW-FORUM-01a: the pickers read `/users/lookup`, which does not require
  // MANAGE_USERS, and not `/users/paginated`.
  it('lists the pickers through the lookup, without status', async () => {
    expect(
      await pathOf(
        usersLookupQueryOptions({ search: 'ana', page: 2, perPage: 10 }),
      ),
    ).toBe('/users/lookup?search=ana&page=2&perPage=10')
  })

  it('encodes the table slug', async () => {
    expect(await pathOf(tableQueryOptions('a/b?c'))).toBe('/tables/a%2Fb%3Fc')
  })

  it('encodes both segments of the row detail', async () => {
    expect(await pathOf(rowQueryOptions('a/b', 'c/d'))).toBe(
      '/tables/a%2Fb/rows/c%2Fd',
    )
  })
})

/**
 * TBL-05/WS-04: a "load more" page in flight when the search changed the key was
 * aborted through the `signal` and, back on the old key, asked again. Without the
 * signal the page finishes and stays in the cache
 * (_doc-lib/tanstack-query.md#guides/query-cancellation).
 */
describe('infinite pickers do not cancel the page in flight', () => {
  beforeEach(() => {
    requestMock.mockReset()
    requestMock.mockResolvedValue({ data: [], meta: {} })
  })

  async function signalSent(options: { queryFn?: unknown }): Promise<unknown> {
    if (typeof options.queryFn !== 'function') return 'no queryFn'
    const controller = new AbortController()
    const pending: unknown = Reflect.apply(options.queryFn, undefined, [
      { signal: controller.signal, pageParam: 2 },
    ])
    await pending
    const init: unknown = requestMock.mock.calls[0]?.[1]
    if (typeof init === 'object' && init !== null && 'signal' in init)
      return init.signal
    return undefined
  }

  it('user lookup', async () => {
    const { usersLookupInfiniteQueryOptions } = await import('./queries/user')
    expect(
      await signalSent(usersLookupInfiniteQueryOptions({})),
    ).toBeUndefined()
  })

  it('users', async () => {
    const { usersInfiniteQueryOptions } = await import('./queries/user')
    expect(await signalSent(usersInfiniteQueryOptions({}))).toBeUndefined()
  })

  it('tables', async () => {
    const { tablesInfiniteQueryOptions } = await import('./queries/table')
    expect(await signalSent(tablesInfiniteQueryOptions({}))).toBeUndefined()
  })

  // ROW-01: a relationship cell of the list asks the related table and unmounts in the
  // middle of it; with the signal the request was aborted and the create form asked again.
  it('table detail', async () => {
    expect(await signalSent(tableQueryOptions('alvo'))).toBeUndefined()
  })

  it('relationship rows', async () => {
    const { relationshipRowsInfiniteQueryOptions } =
      await import('./queries/relationship')
    expect(
      await signalSent(
        relationshipRowsInfiniteQueryOptions({
          tableSlug: 't',
          fieldSlug: 'f',
        }),
      ),
    ).toBeUndefined()
  })
})
