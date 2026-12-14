import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import type {
  InfiniteData,
  UseInfiniteQueryResult,
} from '@tanstack/react-query'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import { cascadeDropdownChildOptionsInfiniteQueryOptions } from '#/integrations/tanstack-query/queries/extensions/forms'
import type { Paginated, WorkspaceRowShowResponse } from '@lowcodejs/shared'

type CascadeOptionReadPaginatedInfiniteOptions = {
  /** Turns the fetch on or off; absent, the factory `enabled` applies. */
  readonly enabled?: boolean
}

/**
 * Child options of a cascading dropdown, page by page.
 *
 * Combobox hook with server-side search (`_standards/frontend.md` §2.1): the
 * previous page stays on screen while the new search arrives
 * (`keepPreviousData`), instead of the combobox emptying on every keystroke.
 */
export function useCascadeOptionReadPaginatedInfinite(
  params: Parameters<typeof cascadeDropdownChildOptionsInfiniteQueryOptions>[0],
  options: CascadeOptionReadPaginatedInfiniteOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<Paginated<WorkspaceRowShowResponse>>,
  HTTPError
> {
  return useInfiniteQuery({
    ...cascadeDropdownChildOptionsInfiniteQueryOptions(params),
    ...(options.enabled !== undefined && { enabled: options.enabled }),
    placeholderData: keepPreviousData,
  })
}
