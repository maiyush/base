import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import {
  DataTableSkeleton,
  DataTableSkeletonActionCell,
  DataTableSkeletonCell,
} from '#/components/common/table'
import { usersQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { redirectToPerPageOverride } from '#/lib/list-per-page'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { validateUsersSearch } from './-search'

const defaultSearch = { page: 1 }

export const Route = createFileRoute('/_private/users/')({
  /**
   * The filters in the URL, checked by hand: the router `validateSearch` is
   * synchronous and these parsers predate the Zod move, so they stay by hand (`docs/TASKS.md`).
   *
   * All optional on output — it is what removes the need for `search` on a navigation
   * that filters nothing. The page floor belongs to the consumer.
   */
  validateSearch: validateUsersSearch,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  pendingComponent: () => (
    <DataTableSkeleton
      headers={[
        m.common_name(),
        m.users_column_email(),
        m.users_column_role(),
        m.common_status(),
        m.common_created_at(),
      ]}
    >
      <DataTableSkeletonCell width="w-45" />
      <DataTableSkeletonCell width="w-50" />
      <DataTableSkeletonCell width="w-25" />
      <DataTableSkeletonCell
        width="w-20"
        height="h-6"
        rounded="rounded-full"
      />
      <DataTableSkeletonCell width="w-40" />
      <DataTableSkeletonActionCell />
    </DataTableSkeleton>
  ),
  loaderDeps: ({ search }) => ({
    page: search.page ?? 1,
    perPage: search.perPage,
    search: search.search,
    trashed: search.trashed,
    'order-name': search['order-name'],
    'order-email': search['order-email'],
    'order-group': search['order-group'],
    'order-status': search['order-status'],
    'order-created-at': search['order-created-at'],
  }),
  beforeLoad: ({ context, location }) => {
    redirectToPerPageOverride(context.queryClient, location, '/users')
  },
  // The metadata groups give the `visibleInList` columns; loaded together so the
  // table does not suspend a second time.
  loader: async ({ context, deps }) => {
    const [users] = await Promise.all([
      context.queryClient.query({
        ...usersQueryOptions(deps),
        staleTime: 'static',
      }),
      context.queryClient.query({
        ...userMetadataGroupsQueryOptions(),
        staleTime: 'static',
      }),
    ])
    return users
  },
  head: createRouteHead({ title: m.users_page_title }),
})
