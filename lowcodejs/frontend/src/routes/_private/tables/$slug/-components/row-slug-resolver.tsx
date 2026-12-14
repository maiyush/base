import { useQuery } from '@tanstack/react-query'
import { Navigate, getRouteApi } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { RoutePending } from '#/components/common/route-status'
import { rowBySlugQueryOptions } from '#/integrations/tanstack-query/queries/row'

const route = getRouteApi('/_private/tables/$slug/$rowSlug/')

/**
 * Resolves the friendly slug -> record on the CLIENT and redirects to the
 * detail page by _id.
 *
 * The resolution is not in the `loader` because this route is just a redirect:
 * what the screen shows is the detail page by `_id`, and resolving on SSR
 * would mean rendering a document that exists only to be swapped on the first
 * frame.
 */
export function RowSlugResolver(): React.JSX.Element {
  const { slug, rowSlug } = route.useParams()
  const { data, isError } = useQuery(rowBySlugQueryOptions(slug, rowSlug))

  if (isError) return <NotFoundPage />

  if (data) {
    return (
      <Navigate
        to="/tables/$slug/row/$rowId"
        params={{ slug, rowId: data._id }}
        state={{ rowView: true }}
        replace
      />
    )
  }

  return <RoutePending />
}
