import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import {
  DataTableSkeleton,
  DataTableSkeletonActionCell,
  DataTableSkeletonCell,
} from '#/components/common/table'
import { groupsQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { redirectToPerPageOverride } from '#/lib/list-per-page'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { validateGroupsSearch } from './-search'

const defaultSearch = { page: 1 }

export const Route = createFileRoute('/_private/groups/')({
  validateSearch: validateGroupsSearch,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  pendingComponent: () => (
    <DataTableSkeleton
      headers={[m.common_name(), 'Slug', m.common_description()]}
    >
      <DataTableSkeletonCell width="w-37.5" />
      <DataTableSkeletonCell width="w-62.5" />
      <DataTableSkeletonActionCell />
    </DataTableSkeleton>
  ),
  loaderDeps: ({ search }) => ({
    page: search.page,
    perPage: search.perPage,
    search: search.search,
    trashed: search.trashed,
    'order-name': search['order-name'],
    'order-description': search['order-description'],
    'order-created-at': search['order-created-at'],
  }),

  beforeLoad: ({ context, location }) => {
    redirectToPerPageOverride(context.queryClient, location, '/groups')
  },
  loader: ({ context, deps }) =>
    context.queryClient.query({
      ...groupsQueryOptions(deps),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.groups_page_title }),
})
