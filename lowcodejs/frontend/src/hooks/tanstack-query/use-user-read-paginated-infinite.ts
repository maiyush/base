import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import type {
  InfiniteData,
  UseInfiniteQueryResult,
} from '@tanstack/react-query'

import type { HTTPError } from '#/integrations/tanstack-query/http'
import { usersInfiniteQueryOptions } from '#/integrations/tanstack-query/queries/user'
import type {
  AdministratorUserShowResponse,
  Paginated,
} from '@lowcodejs/shared'

type UserReadPaginatedInfiniteOptions = {
  /** Turns the fetch on or off; absent, the factory `enabled` applies. */
  readonly enabled?: boolean
  /** Reads the whole installation, not only the workspace members. */
  readonly installationScope?: boolean
}

/**
 * Admin list users (`/users/paginated`), page by page.
 *
 * Combobox hook with server-side search (`_standards/frontend.md` §2.1): the
 * previous page stays on screen while the new search arrives
 * (`keepPreviousData`), instead of the combobox emptying on every keystroke.
 */
export function useUserReadPaginatedInfinite(
  params: Parameters<typeof usersInfiniteQueryOptions>[0],
  options: UserReadPaginatedInfiniteOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<Paginated<AdministratorUserShowResponse>>,
  HTTPError
> {
  return useInfiniteQuery({
    ...usersInfiniteQueryOptions(params, {
      installationScope: options.installationScope,
    }),
    ...(options.enabled !== undefined && { enabled: options.enabled }),
    placeholderData: keepPreviousData,
  })
}
