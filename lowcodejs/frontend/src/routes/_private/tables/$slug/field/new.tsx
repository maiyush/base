import { createFileRoute } from '@tanstack/react-router'

import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { requireTableAction } from '#/lib/menu/require-area'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { validateFieldCreateSearch } from './-search'
import { CreateFieldSkeleton } from '../-components/field-create-skeleton'

export const Route = createFileRoute('/_private/tables/$slug/field/new')({
  staticData: { focus: true },
  validateSearch: validateFieldCreateSearch,
  pendingComponent: CreateFieldSkeleton,
  beforeLoad: ({ context, params }) =>
    requireTableAction(context.queryClient, params.slug, 'CREATE_FIELD'),
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...tableQueryOptions(params.slug),
      staleTime: 'static',
    }),
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.fields_new_page_title({
          table: loaderData?.name ?? m.menus_type_table(),
        }),
      },
    ),
})
