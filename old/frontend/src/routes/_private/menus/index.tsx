import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import {
  DataTableSkeleton,
  DataTableSkeletonActionCell,
  DataTableSkeletonCell,
} from '#/components/common/table'
import { menusQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { redirectToPerPageOverride } from '#/lib/list-per-page'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { validateMenusSearch } from './-search'

const defaultSearch = { page: 1 }

export const Route = createFileRoute('/_private/menus/')({
  validateSearch: validateMenusSearch,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  pendingComponent: () => (
    <DataTableSkeleton
      headers={[
        m.menus_menu_view_position(),
        m.common_name(),
        'Slug',
        m.common_type(),
        m.logs_table_history_created(),
        m.common_created_at(),
      ]}
    >
      <DataTableSkeletonCell width="w-16" />
      <DataTableSkeletonCell width="w-40" />
      <DataTableSkeletonCell width="w-35" />
      <DataTableSkeletonCell
        width="w-24"
        height="h-6"
        rounded="rounded-full"
      />
      <DataTableSkeletonCell width="w-28" />
      <DataTableSkeletonCell width="w-36" />
      <DataTableSkeletonActionCell />
    </DataTableSkeleton>
  ),
  loaderDeps: ({ search }) => ({
    page: search.page,
    perPage: search.perPage,
    search: search.search,
    trashed: search.trashed,
    'order-name': search['order-name'],
    'order-position': search['order-position'],
    'order-slug': search['order-slug'],
    'order-type': search['order-type'],
    'order-created-at': search['order-created-at'],
    'order-owner': search['order-owner'],
  }),
  beforeLoad: ({ context, location }) => {
    redirectToPerPageOverride(context.queryClient, location, '/menus')
  },
  loader: ({ context, deps }) =>
    context.queryClient.query({
      ...menusQueryOptions(deps),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.menus_page_title }),
})
