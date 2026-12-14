/*
 * The API read contract: path, method and response shape of each endpoint the
 * application reads, one file per module (`queries/<module>.ts`, mirroring the
 * backend `features/<module>/`); what everybody uses lives here.
 *
 * The factories return the TanStack Query options object, declared through
 * `ReadOptions`/`ReadInfiniteOptions` (data + key): the same type
 * `queryOptions` would infer, only written out, so a shape change shows up in the
 * signature and not only in the consumers.
 *
 * **`queryOptions()` always**, even for a single query: it is what makes
 * `beforeLoad`/`loader` and the component use literally the same key, and the
 * second reuse the cache the first filled instead of repeating the
 * request. A hand-written object in the component reintroduces the waterfall with
 * no visible symptom: the screen works, it just fetches twice.
 *
 * **The `signal` goes in every `queryFn`.** Without it, a query that unmounts before
 * resolving cancels nothing, and the late response of a screen that already left arrives
 * after the current one. Mutations do not get it.
 *
 * **The `enabled` trap:** `query()` **ignores** it. The detail factories declare
 * it for the component path (a dialog that opens before having an id), and in the
 * `loader` it protects nothing; there the id comes from the route param, and the
 * route would not match without it. A new factory with an `enabled` that depends on
 * something missing in the loader fetches anyway.
 */
import type {
  InfiniteData,
  QueryKey,
  QueryKeyWithDataTag,
  UnusedSkipTokenInfiniteOptions,
  UnusedSkipTokenOptions,
} from '@tanstack/react-query'

import type { Merge, Paginated } from '@lowcodejs/shared'

import type { HTTPError } from '../http'

/**
 * The factories' return: the same object `queryOptions` and
 * `infiniteQueryOptions` return through the overload without `skipToken` (the one
 * every factory here matches), named by data and key. It is the type that makes
 * `beforeLoad`, `loader` and component read the same cache.
 */
export type ReadOptions<TData, TKey extends QueryKey> = Merge<
  UnusedSkipTokenOptions<TData, HTTPError, TData, TKey>,
  QueryKeyWithDataTag<TKey, TData, HTTPError>
>

export type ReadInfiniteOptions<
  TPage,
  TKey extends QueryKey,
  TPageParam,
> = Merge<
  UnusedSkipTokenInfiniteOptions<
    TPage,
    HTTPError,
    InfiniteData<TPage>,
    TKey,
    TPageParam
  >,
  QueryKeyWithDataTag<TKey, InfiniteData<TPage>, HTTPError>
>

export function nextPageOrUndefined(
  lastPage: Paginated<unknown>,
): number | undefined {
  if (lastPage.meta.page < lastPage.meta.lastPage) {
    return lastPage.meta.page + 1
  }
  return undefined
}
