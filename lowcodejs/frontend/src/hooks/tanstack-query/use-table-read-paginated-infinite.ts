import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import type {
  InfiniteData,
  UseInfiniteQueryResult,
} from '@tanstack/react-query'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import { tablesInfiniteQueryOptions } from '#/integrations/tanstack-query/queries/table'
import type { Paginated, WorkspaceTableShowResponse } from '@lowcodejs/shared'

type TableReadPaginatedInfiniteOptions = {
  /** Turns the fetch on or off; absent, the factory `enabled` applies. */
  readonly enabled?: boolean
}

/**
 * Tables, page by page.
 *
 * Combobox hook with server-side search (`_standards/frontend.md` §2.1): the
 * previous page stays on screen while the new search arrives
 * (`keepPreviousData`), instead of the combobox emptying on every keystroke.
 */
export function useTableReadPaginatedInfinite(
  params: Parameters<typeof tablesInfiniteQueryOptions>[0],
  options: TableReadPaginatedInfiniteOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<Paginated<WorkspaceTableShowResponse>>,
  HTTPError
> {
  return useInfiniteQuery({
    ...tablesInfiniteQueryOptions(params),
    ...(options.enabled !== undefined && { enabled: options.enabled }),
    placeholderData: keepPreviousData,
  })
}
