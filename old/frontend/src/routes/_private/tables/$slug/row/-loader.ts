import type { QueryClient } from '@tanstack/react-query'
import { noop } from '@tanstack/react-query'

import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { getSessionUser } from '#/integrations/tanstack-query/queries/user'
import { fetchRowPreview } from '#/lib/row-preview'
import type { RowPreview } from '#/lib/row-preview'

type LoadRowRouteInput = {
  readonly queryClient: QueryClient
  readonly slug: string
  /** The record; none on the create form, which has no preview. */
  readonly rowId?: string
}

/**
 * The loader of the record screens (new, detail, edit).
 *
 * The record preview (title + table) for the shared link `<title>`/`og:title`,
 * through the route that has no visibility guard: the
 * crawler is anonymous, and `show` would reject a restricted table. The table itself
 * is only preloaded for whoever is signed in, as before — the screen handles
 * 401/403/404 by itself.
 */
export async function loadRowRoute({
  queryClient,
  slug,
  rowId,
}: LoadRowRouteInput): Promise<{ preview: RowPreview | null }> {
  if (getSessionUser(queryClient)) {
    // It only warms the cache, and the error belongs to the screen: the `.catch(noop)` is what
    // keeps the un-awaited `query()` from rejecting with nobody listening
    // (unhandled rejection) on a restricted table.
    void queryClient.query(tableQueryOptions(slug)).catch(noop)
  }

  return {
    preview: await fetchRowPreview({ tableSlug: slug, rowId }),
  }
}
