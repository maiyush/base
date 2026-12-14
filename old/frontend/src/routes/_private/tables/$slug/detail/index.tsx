import { createFileRoute } from '@tanstack/react-router'

import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { requireTableAction } from '#/lib/menu/require-area'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { TableFieldsDetailSkeleton } from '../-components/detail-fields-skeleton'

export const Route = createFileRoute('/_private/tables/$slug/detail/')({
  staticData: { focus: true },
  beforeLoad: ({ context, params }) =>
    requireTableAction(context.queryClient, params.slug, 'UPDATE_TABLE'),
  pendingComponent: TableFieldsDetailSkeleton,
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...tableQueryOptions(params.slug),
      staleTime: 'static',
    }),
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.tables_detail_page_title({
          name: loaderData?.name ?? m.tables_page_title_fallback(),
        }),
      },
    ),
})
