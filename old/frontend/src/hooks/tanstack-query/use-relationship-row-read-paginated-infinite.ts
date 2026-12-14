import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import type {
  InfiniteData,
  UseInfiniteQueryResult,
} from '@tanstack/react-query'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import { relationshipRowsInfiniteQueryOptions } from '#/integrations/tanstack-query/queries/relationship'
import type { Paginated, WorkspaceRowShowResponse } from '@lowcodejs/shared'

type RelationshipRowReadPaginatedInfiniteOptions = {
  /** Turns the fetch on or off; absent, the factory `enabled` applies. */
  readonly enabled?: boolean
}

/**
 * Candidate records of a relationship field, page by page.
 *
 * Combobox hook with server-side search (`_standards/frontend.md` §2.1): the
 * previous page stays on screen while the new search arrives
 * (`keepPreviousData`), instead of the combobox emptying on every keystroke.
 */
export function useRelationshipRowReadPaginatedInfinite(
  params: Parameters<typeof relationshipRowsInfiniteQueryOptions>[0],
  options: RelationshipRowReadPaginatedInfiniteOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<Paginated<WorkspaceRowShowResponse>>,
  HTTPError
> {
  return useInfiniteQuery({
    ...relationshipRowsInfiniteQueryOptions(params),
    ...(options.enabled !== undefined && { enabled: options.enabled }),
    placeholderData: keepPreviousData,
  })
}
