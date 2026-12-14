import { useQueries, useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { rowQueryOptions } from '#/integrations/tanstack-query/queries/row'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import {
  userLookupQueryOptions,
  userQueryOptions,
} from '#/integrations/tanstack-query/queries/user'
import { mergeById, queryResultsById } from '#/lib/by-id'
import { OBJECT_ID_REGEX } from '@lowcodejs/shared'
import type {
  AdministratorUserLookupResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

/**
 * Where the user fetched by id comes from.
 *
 * - `lookup`: `GET /users/lookup/:_id`, session only, member of the current
 *   workspace. It is the pickers' one (forum, USER field, table guests).
 * - `admin`: `GET /users/:_id`, requires MANAGE_USERS. Only the member invite
 *   (`installationScope`) uses it, because it lists the whole installation.
 */
export type UsersByIdSource = 'lookup' | 'admin'

/**
 * The users of `ids` that are not in `known` yet, one by one.
 *
 * It is the `knownUsers` of the Base UI Combobox docs: the selected record
 * must be in `items` for the chip to have a label when it is outside the
 * loaded page. The paginated list (`/users/lookup` or `/users/paginated`)
 * only knows the pages the user opened, so the table owner or a
 * guest whose name comes after "M" showed up as an ObjectId until someone
 * scrolled the list.
 *
 * `source` picks the route: the pickers stay on `lookup` (a regular user
 * got 403 on `/users/:_id`, VIEW-FORUM-01a); `admin` is only for the member
 * invite.
 *
 * `useQueries`, not a `map` of `useQuery`: the count varies on every
 * render (TanStack Query parallel-queries guide). An id that fails (deleted
 * account, outside the workspace, no permission) is simply left out of the map.
 */
export function useUsersById(
  ids: ReadonlyArray<string>,
  known: ReadonlyMap<string, AdministratorUserLookupResponse>,
  source: UsersByIdSource = 'lookup',
): Map<string, AdministratorUserLookupResponse> {
  const missing = ids.filter((id) => id && !known.has(id))

  return useQueries({
    queries: missing.map((id) => {
      if (source === 'admin') return userQueryOptions(id)
      return userLookupQueryOptions(id)
    }),
    combine: queryResultsById,
  })
}

const EMPTY: ReadonlyMap<string, WorkspaceTableShowResponse> = new Map()

/**
 * The tables of `ids` that are not in `known` yet, in a single request.
 *
 * Same reason as `useUsersById`: the selected one must be in the Combobox `items`,
 * and the paginated list only knows the open page. There is no
 * `GET /tables/:id` (show is by slug), so it goes through the `_ids` filter of
 * `/tables/paginated`, which the backend intersects with what the actor can see.
 */
export function useTablesById(
  ids: ReadonlyArray<string>,
  known: ReadonlyMap<string, WorkspaceTableShowResponse>,
): ReadonlyMap<string, WorkspaceTableShowResponse> {
  // ObjectId only: the Setting returns the native templates in `MODEL_CLONE_TABLES`
  // with a fake `_id` (`KANBAN_TEMPLATE`...), which are not tables and which the
  // API `_ids` rejects with 422, bringing down the fetch of the valid ids with it.
  const missing = ids.filter((id) => OBJECT_ID_REGEX.test(id) && !known.has(id))

  const { data } = useQuery({
    // ponytail: `perPage` cap of 100; above that the excess stays without a
    // label. Paginate here only when a picker has more than 100 chosen.
    ...tablesQueryOptions({
      _ids: missing,
      perPage: Math.min(missing.length, 100),
    }),
    enabled: missing.length > 0,
  })

  if (!data) return EMPTY
  return new Map(data.data.map((table) => [table._id, table]))
}

/**
 * The records of `tableSlug` with id in `ids` that are not in `known` yet,
 * one by one.
 *
 * The `useUsersById` counterpart for the relationship pickers: the link already
 * saved and the filter from the URL point to records the paginated list
 * may not have loaded, and without fetching by id the chip showed the
 * ObjectId (filter) or vanished (relationship field).
 */
export function useRowsById(
  tableSlug: string,
  ids: ReadonlyArray<string>,
  known: ReadonlyMap<string, WorkspaceRowShowResponse>,
): Map<string, WorkspaceRowShowResponse> {
  const missing = ids.filter((id) => id && !known.has(id))

  return useQueries({
    queries: missing.map((id) => rowQueryOptions(tableSlug, id)),
    combine: queryResultsById,
  })
}

/**
 * The rows of the pages of a picker `useInfiniteQuery`, and the cache by
 * `_id` of everything that has passed through them. The chip of what is chosen reads from the
 * cache: the search swaps the pages, and without it the chip vanished along with the row.
 *
 * It was the same `useMemo` + `useEffect` pair copied in each paginated combobox.
 */
export function usePagedCache<T extends { _id: string }>(
  pages: ReadonlyArray<{ data: Array<T> }> | undefined,
): {
  rows: Array<T>
  cache: Map<string, T>
  setCache: React.Dispatch<React.SetStateAction<Map<string, T>>>
} {
  const rows = pages?.flatMap((page) => page.data) ?? []

  const [cache, setCache] = React.useState<Map<string, T>>(
    () => new Map(rows.map((row) => [row._id, row])),
  )

  // The new page enters the cache in render itself, without an effect: "adjusting
  // state when a prop changes" (react.dev/learn/you-might-not-need-an-effect).
  const [seenPages, setSeenPages] = React.useState(pages)
  if (pages !== seenPages) {
    setSeenPages(pages)
    if (rows.length > 0) setCache((prev) => mergeById(prev, rows))
  }

  return { rows, cache, setCache }
}
