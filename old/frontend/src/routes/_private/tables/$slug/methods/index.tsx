import { createFileRoute } from '@tanstack/react-router'

import { RoutePending } from '#/components/common/route-status'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { requireTableAction } from '#/lib/menu/require-area'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/tables/$slug/methods/')({
  staticData: { focus: true },
  beforeLoad: ({ context, params }) =>
    requireTableAction(context.queryClient, params.slug, 'UPDATE_TABLE'),
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...tableQueryOptions(params.slug),
      staleTime: 'static',
    }),
  // Without it the screen stayed blank while the loader ran.
  pendingComponent: RoutePending,
  head: ({ loaderData, matches }) => {
    let title: string = m.tables_methods_page_title()
    if (loaderData?.name) {
      title = m.tables_methods_page_title_named({ name: loaderData.name })
    }
    return buildRouteHead({ matches }, { title })
  },
})
