import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { search } from '#/lib/list-search'
import type {
  Paginated,
  WorkspaceRelationshipLinkResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import { nextPageOrUndefined } from './_shared'
import type { ReadInfiniteOptions, ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /tables/:slug/relationship-rows
// ---------------------------------------------------------------------------

export const relationshipRowsQueryOptions = (params: {
  tableSlug: string
  fieldSlug: string
  search?: string
  page?: number
  perPage?: number
  excludeSelfId?: string
}): ReadOptions<
  Paginated<WorkspaceRowShowResponse>,
  ReturnType<typeof queryKeys.relationships.rows>
> => {
  // `fieldSlug` stays out of the key on purpose; see
  // `hooks/tanstack-query/_query-keys.ts`. What goes in is exactly what travels in the request, with the defaults already
  // resolved, so the key does not depend on `undefined` becoming `1`/`10` further
  // down.
  const resolved = {
    page: params.page ?? 1,
    perPage: params.perPage ?? 10,
    search: params.search,
    excludeSelfId: params.excludeSelfId,
  }
  return queryOptions({
    queryKey: queryKeys.relationships.rows(params.tableSlug, resolved),
    queryFn: async ({ signal }) => {
      return request<Paginated<WorkspaceRowShowResponse>>(
        apiPath`/tables/${params.tableSlug}/rows/paginated`.concat(
          search(resolved),
        ),
        { signal },
      )
    },
    enabled: Boolean(params.tableSlug),
    // Without this, changing pages goes through `pending` and the list empties.
    placeholderData: keepPreviousData,
  })
}

export const relationshipRowsInfiniteQueryOptions = (params: {
  tableSlug: string
  fieldSlug: string
  search?: string
  perPage?: number
  excludeLinked?: boolean
  relationshipId?: string
  excludeSide?: 'source' | 'target'
  excludeForRecordId?: string
  excludeSelfId?: string
}): ReadInfiniteOptions<
  Paginated<WorkspaceRowShowResponse>,
  ReturnType<typeof queryKeys.relationships.infinite>,
  number
> => {
  // The exclusion trio only goes in the request when all three come together. Resolving
  // that **once** keeps the key identical to the request: `excludeLinked` alone,
  // without `relationshipId`, does not change the request and so must not change the key.
  let linked:
    | {
        excludeLinked: 'true'
        relationshipId: string
        excludeSide: 'source' | 'target'
        excludeForRecordId?: string
      }
    | undefined = undefined

  if (params.excludeLinked && params.relationshipId && params.excludeSide) {
    linked = {
      excludeLinked: 'true',
      relationshipId: params.relationshipId,
      excludeSide: params.excludeSide,
      ...(params.excludeForRecordId && {
        excludeForRecordId: params.excludeForRecordId,
      }),
    }
  }

  const perPage = params.perPage ?? 10

  return infiniteQueryOptions({
    // `fieldSlug` stays out of the key on purpose; see `_query-keys.ts`.
    queryKey: queryKeys.relationships.infinite(params.tableSlug, {
      search: params.search,
      perPage,
      excludeLinked: Boolean(linked),
      relationshipId: linked?.relationshipId,
      excludeSide: linked?.excludeSide,
      excludeForRecordId: linked?.excludeForRecordId,
      excludeSelfId: params.excludeSelfId,
    }),
    // No `signal`: a "load more" page in flight when the search changes the key would be
    // aborted and asked again on the way back (TBL-05, WS-04). Unconsumed, it finishes
    // and stays cached (_doc-lib/tanstack-query.md#guides/query-cancellation).
    queryFn: async ({ pageParam }) => {
      return request<Paginated<WorkspaceRowShowResponse>>(
        apiPath`/tables/${params.tableSlug}/rows/paginated`.concat(
          search({
            page: pageParam,
            perPage,
            search: params.search,
            excludeSelfId: params.excludeSelfId,
            // A draft is not a relationship option.
            excludeDrafts: 'true',
            ...linked,
          }),
        ),
      )
    },
    enabled: Boolean(params.tableSlug),
    initialPageParam: 1,
    getNextPageParam: nextPageOrUndefined,
  })
}

export type RelationshipLinkListParams = {
  tableSlug: string
  relationshipId: string
  side: 'source' | 'target'
  recordId: string
  page?: number
  perPage?: number
}

// ---------------------------------------------------------------------------
// /tables/:slug/relationships/:id/links
// ---------------------------------------------------------------------------

export const relationshipLinksQueryOptions = (
  params: RelationshipLinkListParams,
): ReadOptions<
  Paginated<WorkspaceRelationshipLinkResponse>,
  ReturnType<typeof queryKeys.relationships.linksPaginated>
> => {
  const page = params.page ?? 1
  const perPage = params.perPage ?? 10
  return queryOptions({
    queryKey: queryKeys.relationships.linksPaginated(
      params.tableSlug,
      params.relationshipId,
      params.side,
      params.recordId,
      { page, perPage },
    ),
    queryFn: async ({ signal }) =>
      request<Paginated<WorkspaceRelationshipLinkResponse>>(
        apiPath`/tables/${params.tableSlug}/relationships/${params.relationshipId}/links`.concat(
          search({
            side: params.side,
            recordId: params.recordId,
            page,
            perPage,
          }),
        ),
        { signal },
      ),
    // Without this, changing pages goes through `pending` and the list empties.
    placeholderData: keepPreviousData,
  })
}
