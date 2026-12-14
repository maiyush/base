import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { FILE_IMPORT_STATUS } from '#/lib/entity'
import { search } from '#/lib/list-search'
import type {
  Paginated,
  WorkspaceTableImportStatusResponse,
  WorkspaceTablePaginateQuery,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { apiPath, request } from '../http'
import { nextPageOrUndefined } from './_shared'
import type { ReadInfiniteOptions, ReadOptions } from './_shared'

// ---------------------------------------------------------------------------
// /tables
// ---------------------------------------------------------------------------

export const tablesQueryOptions = (
  params: WorkspaceTablePaginateQuery,
): ReadOptions<
  Paginated<WorkspaceTableShowResponse>,
  ReturnType<typeof queryKeys.tables.list>
> =>
  queryOptions({
    queryKey: queryKeys.tables.list(params),
    queryFn: async ({ signal }) => {
      return request<Paginated<WorkspaceTableShowResponse>>(
        '/tables/paginated'.concat(search(params)),
        { signal },
      )
    },
    placeholderData: keepPreviousData,
  })

export const tableQueryOptions = (
  slug: string,
): ReadOptions<
  WorkspaceTableShowResponse,
  ReturnType<typeof queryKeys.tables.detail>
> =>
  queryOptions({
    queryKey: queryKeys.tables.detail(slug),
    // No `signal`: the table metadata is read by many components (relationship cells,
    // fields, forms) that mount and unmount freely; an unmount mid-flight aborted the
    // request and the next reader asked again (ROW-01). Unconsumed, it finishes and stays
    // cached (_doc-lib/tanstack-query.md#guides/query-cancellation).
    queryFn: async () => {
      return request<WorkspaceTableShowResponse>(apiPath`/tables/${slug}`)
    },
    enabled: Boolean(slug),
  })

export const tablesInfiniteQueryOptions = (
  params: WorkspaceTablePaginateQuery = {},
): ReadInfiniteOptions<
  Paginated<WorkspaceTableShowResponse>,
  ReturnType<typeof queryKeys.tables.infinite>,
  number
> =>
  infiniteQueryOptions({
    queryKey: queryKeys.tables.infinite(params),
    // No `signal`: a "load more" page in flight when the search changes the key would be
    // aborted and asked again on the way back (TBL-05, WS-04). Unconsumed, it finishes
    // and stays cached (_doc-lib/tanstack-query.md#guides/query-cancellation).
    queryFn: async ({ pageParam }) => {
      return request<Paginated<WorkspaceTableShowResponse>>(
        '/tables/paginated'.concat(search({ ...params, page: pageParam })),
      )
    },
    initialPageParam: params.page ?? 1,
    getNextPageParam: nextPageOrUndefined,
  })

// ---------------------------------------------------------------------------
// /tables/imports/:importId
// ---------------------------------------------------------------------------

/** States where the job has ended: there is nothing to ask again. */
const FILE_IMPORT_SETTLED: ReadonlyArray<string> = [
  FILE_IMPORT_STATUS.COMPLETED,
  FILE_IMPORT_STATUS.PARTIAL,
  FILE_IMPORT_STATUS.FAILED,
]

/**
 * The import progress read from the document.
 *
 * It is the socket's **pair**, not a replacement: the socket serves the open tab, and
 * this query serves the first paint of step 5, which needs state before the
 * first event arrives, and whoever reloaded the page in the middle of the job.
 */
export const tableFileImportStatusQueryOptions = (
  importId: string | null,
): ReadOptions<
  WorkspaceTableImportStatusResponse,
  ReturnType<typeof queryKeys.tables.fileImport>
> =>
  queryOptions({
    queryKey: queryKeys.tables.fileImport(importId ?? ''),
    queryFn: async ({ signal }) => {
      return request<WorkspaceTableImportStatusResponse>(
        apiPath`/tables/imports/${importId ?? ''}`,
        { signal },
      )
    },
    enabled: Boolean(importId),
    /**
     * The function form is the point: returning `false` turns the timer off by itself
     * when the job ends. It is a property of the resource, not a screen decision:
     * any consumer of this status wants to stop asking at the same
     * moment. By default polling pauses with the tab out of focus, which is the
     * right behavior here: the job lives on the server.
     */
    refetchInterval: (query) => {
      const status = query.state.data?.status
      if (status && FILE_IMPORT_SETTLED.includes(status)) return false
      return 5_000
    },
  })
