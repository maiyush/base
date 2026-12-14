import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import type {
  InfiniteData,
  UseInfiniteQueryResult,
} from '@tanstack/react-query'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import { usersLookupInfiniteQueryOptions } from '#/integrations/tanstack-query/queries/user'
import type {
  AdministratorUserLookupResponse,
  Paginated,
} from '@lowcodejs/shared'

type UserLookupReadPaginatedInfiniteOptions = {
  /** Turns the fetch on or off; absent, the factory `enabled` applies. */
  readonly enabled?: boolean
}

/**
 * Picker users (`/users/lookup`), page by page.
 *
 * Combobox hook with server-side search (`_standards/frontend.md` §2.1): the
 * previous page stays on screen while the new search arrives
 * (`keepPreviousData`), instead of the combobox emptying on every keystroke.
 */
export function useUserLookupReadPaginatedInfinite(
  params: Parameters<typeof usersLookupInfiniteQueryOptions>[0],
  options: UserLookupReadPaginatedInfiniteOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<Paginated<AdministratorUserLookupResponse>>,
  HTTPError
> {
  return useInfiniteQuery({
    ...usersLookupInfiniteQueryOptions(params),
    ...(options.enabled !== undefined && { enabled: options.enabled }),
    placeholderData: keepPreviousData,
  })
}
