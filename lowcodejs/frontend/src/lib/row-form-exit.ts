import type { QueryClient } from '@tanstack/react-query'

import { invalidateResources } from '#/integrations/tanstack-query/invalidate'

type LeaveRowFormInput = {
  queryClient: QueryClient
  slug: string
  /** The record open in the form; without it (abandoned create) only the list. */
  rowId?: string | null
  /** The exit navigation: the record view or the list. */
  back?: () => void | Promise<void>
}

/**
 * Leaves the record form and syncs the cache **once**.
 *
 * The form does not write to the cache on every save (it re-rendered the open form), so
 * syncing is left for the exit. Before, it invalidated the record and only
 * then navigated: the refetch went out with the edit screen still mounted, in the middle
 * of navigation. If the query observer swaps on that path (`StrictMode`
 * remount in dev, a target with another tree), the in-flight GET is aborted
 * (the `queryFn` consumes the `signal`) and the observer mounting on the other side
 * finds the query invalidated and refetches; and a GET already in flight was
 * canceled and refetched by the default `cancelRefetch`. In both cases the record
 * GET went out twice on save.
 *
 * Now navigation comes first and invalidation after, with the target already
 * mounted: on the view the observer refetches the GET once; on the list there is no
 * record observer and the query is only marked stale.
 * `cancelRefetch: false` reuses a GET already in flight.
 */
export async function leaveRowForm({
  queryClient,
  slug,
  rowId,
  back,
}: LeaveRowFormInput): Promise<void> {
  // The list is not mounted on this screen: it only goes stale, and refetches on mount.
  void invalidateResources(queryClient, [['rowLists', slug]])

  await back?.()

  if (!rowId) return
  await invalidateResources(queryClient, [['row', slug, rowId]], {
    cancelRefetch: false,
  })
}
