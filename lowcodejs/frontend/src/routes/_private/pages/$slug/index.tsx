import { createFileRoute } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { pageQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { PageSkeleton } from '../-components/skeleton'

export const Route = createFileRoute('/_private/pages/$slug/')({
  pendingComponent: PageSkeleton,
  notFoundComponent: NotFoundPage,
  loader: ({ context, params }) =>
    loadOrNotFound(
      context.queryClient.query({
        ...pageQueryOptions(params.slug),
        staleTime: 'static',
      }),
    ),
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      { title: loaderData?.name || m.menus_type_page() },
    ),
})
