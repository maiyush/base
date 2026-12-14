import type { QueryClient } from '@tanstack/react-query'
import { redirect } from '@tanstack/react-router'
import type { ParsedLocation } from '@tanstack/react-router'

import { resolvePerPageOverride } from '#/integrations/tanstack-query/queries/setting'

/** The paginated lists that follow the installation `PAGINATION_PER_PAGE`. */
type PaginatedListRoute =
  '/users' | '/groups' | '/menus' | '/logs' | '/error-logs'

/**
 * Takes the list to the `perPage` configured in the Setting when the URL did not
 * choose one.
 *
 * It was the same block in the `beforeLoad` of the five lists. Whether there is a
 * value to apply is decided by `resolvePerPageOverride`; a useless value or one equal to the
 * default does not redirect, and that is what prevents `beforeLoad` from re-entering in a
 * loop. `/tables` is left out: there the same redirect also injects the default
 * order.
 */
export function redirectToPerPageOverride(
  queryClient: QueryClient,
  location: Pick<ParsedLocation, 'searchStr'>,
  to: PaginatedListRoute,
): void {
  if (location.searchStr.includes('perPage')) return

  const perPage = resolvePerPageOverride(queryClient)
  if (perPage === undefined) return

  throw redirect({
    to,
    search: (prev) => ({ ...prev, perPage }),
    replace: true,
  })
}
