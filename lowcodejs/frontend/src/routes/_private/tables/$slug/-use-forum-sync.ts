import { useQuery } from '@tanstack/react-query'

import {
  rowQueryOptions,
  rowsQueryOptions,
} from '#/integrations/tanstack-query/queries/row'
import type { RowRawFilters, WorkspaceRowShowResponse } from '@lowcodejs/shared'

export const FORUM_SYNC_INTERVAL_MS = 5000

const SYNC_OPTIONS = {
  // Fresh for one cycle: with `staleTime: 0` the mount fetched again the list
  // the SSR had just seeded (the same GET twice, X-03). `refetchInterval` polls
  // whatever the staleness, so the cycle is unchanged
  // (_doc-lib/tanstack-query.md#guides/important-defaults).
  staleTime: FORUM_SYNC_INTERVAL_MS,
  refetchInterval: FORUM_SYNC_INTERVAL_MS,
  // In the background the polling goes on, as the `setInterval` did.
  refetchIntervalInBackground: true,
} as const

/**
 * The forum polling through Query (`refetchInterval`), not through
 * `window.setInterval` (`_standards/frontend.md` §2): the channels list is the
 * same query as the listing (`listParams`, filters included), and the result
 * arrives through the parent `data`; the active channel is its detail, returned here.
 * Query does not stack an in-flight fetch nor keep a response of a switched channel.
 */
export function useForumSync(
  tableSlug: string,
  listParams: RowRawFilters,
  activeRowId: string | null,
): WorkspaceRowShowResponse | undefined {
  useQuery({ ...rowsQueryOptions(tableSlug, listParams), ...SYNC_OPTIONS })
  const activeChannel = useQuery({
    ...rowQueryOptions(tableSlug, activeRowId ?? ''),
    ...SYNC_OPTIONS,
  })
  if (activeChannel.data?._id !== activeRowId) return undefined
  return activeChannel.data
}
