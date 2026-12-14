import { useQueryClient } from '@tanstack/react-query'

import { queryKeys } from '#/hooks/tanstack-query/_query-keys'
import { rowsQueryOptions } from '#/integrations/tanstack-query/queries/row'
import type {
  Paginated,
  RowRawFilters,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

type RowsUpdate = (
  rows: Array<WorkspaceRowShowResponse>,
) => Array<WorkspaceRowShowResponse>

/** The list as it was before an optimistic write; `undefined` when empty. */
export type RowListSnapshot = Paginated<WorkspaceRowShowResponse> | undefined

export type RowListCache = {
  /**
   * Writes the rows of the list the view shows, in the same cache entry the
   * route reads (`rowsQueryOptions(tableSlug, listParams)`), so the view gets
   * them back through `data`. An in-flight refetch of that list is cancelled
   * first: it may have left before the write and would bring the old rows
   * back when it lands.
   */
  readonly setRows: (update: RowsUpdate) => Promise<void>
  /**
   * Optimistic write: cancel, snapshot, write. The snapshot goes to `restore`
   * when the server refuses.
   */
  readonly applyOptimistic: (update: RowsUpdate) => Promise<RowListSnapshot>
  readonly restore: (snapshot: RowListSnapshot) => void
  /**
   * The row the API returned after a save, written into **every** list of the
   * table that holds it (other pages, filters, views), not only the one in
   * view. Invalidating alone left the board on the old card until the refetch
   * landed, and a refetch that failed or came back late left it there for good
   * (_doc-lib/tanstack-query.md#guides/updates-from-mutation-responses). The
   * caller still invalidates afterwards to reconcile with the server.
   */
  readonly replaceInAllLists: (row: WorkspaceRowShowResponse) => Promise<void>
}

/**
 * The rows of a table view live in the Query cache, not in a `useState` copy
 * of `data` (`_standards/frontend.md` §2, §2.3). Calendar, Gantt, Forum and
 * Kanban write through here.
 */
export function useRowListCache(
  tableSlug: string,
  listParams: RowRawFilters,
): RowListCache {
  const queryClient = useQueryClient()
  const queryKey = rowsQueryOptions(tableSlug, listParams).queryKey

  function write(update: RowsUpdate): void {
    queryClient.setQueryData(queryKey, (old) => {
      if (!old) return old
      return { ...old, data: update(old.data) }
    })
  }

  async function cancel(): Promise<void> {
    await queryClient.cancelQueries({ queryKey, exact: true })
  }

  return {
    async setRows(update: RowsUpdate): Promise<void> {
      await cancel()
      write(update)
    },
    async applyOptimistic(update: RowsUpdate): Promise<RowListSnapshot> {
      await cancel()
      const snapshot = queryClient.getQueryData(queryKey)
      write(update)
      return snapshot
    },
    restore(snapshot: RowListSnapshot): void {
      queryClient.setQueryData(queryKey, snapshot)
    },
    async replaceInAllLists(row: WorkspaceRowShowResponse): Promise<void> {
      const lists = { queryKey: queryKeys.rows.lists(tableSlug) }
      await queryClient.cancelQueries(lists)
      queryClient.setQueriesData<Paginated<WorkspaceRowShowResponse>>(
        lists,
        (old) => {
          if (!old?.data.some((item) => item._id === row._id)) return old
          return {
            ...old,
            data: old.data.map((item) => {
              if (item._id === row._id) return row
              return item
            }),
          }
        },
      )
    },
  }
}
