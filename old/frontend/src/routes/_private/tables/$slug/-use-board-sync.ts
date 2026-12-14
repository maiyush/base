import { useQuery } from '@tanstack/react-query'

import { rowsQueryOptions } from '#/integrations/tanstack-query/queries/row'
import type { RowRawFilters } from '@lowcodejs/shared'

export const BOARD_SYNC_INTERVAL_MS = 10_000

/**
 * Keeps the board list in step with what other users and tabs save. The board
 * had no polling nor socket for rows: a card changed elsewhere only showed up
 * with F5. Same query as the view (`listParams`), so the result arrives through
 * the parent `data`.
 *
 * `refetchInterval` only while the tab is visible (`refetchIntervalInBackground`
 * stays `false`), and `refetchOnWindowFocus` (a default) covers coming back to
 * the tab (_doc-lib/tanstack-query.md#guides/important-defaults). Paused while a
 * card is dragged: a list landing mid-drag would move the card under the cursor.
 */
export function useBoardSync(
  tableSlug: string,
  listParams: RowRawFilters,
  paused: boolean,
): void {
  let refetchInterval: number | false = BOARD_SYNC_INTERVAL_MS
  if (paused) refetchInterval = false
  useQuery({ ...rowsQueryOptions(tableSlug, listParams), refetchInterval })
}
