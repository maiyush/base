import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { requireTableAction } from '#/lib/menu/require-area'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { TableFieldsDetailSkeleton } from './-components/detail-fields-skeleton'

export const Route = createFileRoute('/_private/tables/$slug/edit')({
  staticData: { focus: true },
  beforeLoad: ({ context, params }) =>
    requireTableAction(context.queryClient, params.slug, 'UPDATE_TABLE'),
  pendingComponent: TableFieldsDetailSkeleton,
  notFoundComponent: NotFoundPage,
  loader: async ({ context, params }) => {
    const table = await loadOrNotFound(
      context.queryClient.query({
        ...tableQueryOptions(params.slug),
        staleTime: 'static',
      }),
    )

    // A trashed table has no edit form (the detail hides "Editar" and offers
    // "Restaurar"), so the URL falls back to the detail.
    if (table.trashed) {
      throw redirect({ to: '/tables/$slug/detail', params, replace: true })
    }

    return table
  },
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.tables_edit_page_title({
          name: loaderData?.name ?? m.tables_page_title_fallback(),
        }),
      },
    ),
})
