import {
  createFileRoute,
  redirect,
  stripSearchParams,
} from '@tanstack/react-router'

import {
  DataTableSkeleton,
  DataTableSkeletonActionCell,
  DataTableSkeletonCell,
} from '#/components/common/table'
import { resolvePerPageOverride } from '#/integrations/tanstack-query/queries/setting'
import { tablesQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { validateTablesSearch } from './-search'

const defaultSearch = { page: 1 }

/** The sortable columns: with none of them in the URL, the list opens by date. */
const SORT_KEYS = [
  'order-name',
  'order-link',
  'order-created-at',
  'order-owner',
] as const

export const Route = createFileRoute('/_private/tables/')({
  validateSearch: validateTablesSearch,
  pendingComponent: () => (
    <DataTableSkeleton
      headers={[
        m.menus_type_table(),
        m.tables_column_link(),
        m.tables_column_visibility(),
        m.logs_table_history_created(),
        m.common_created_at(),
      ]}
    >
      <DataTableSkeletonCell width="w-40" />
      <DataTableSkeletonCell width="w-32" />
      <DataTableSkeletonCell width="w-36" />
      <DataTableSkeletonCell width="w-36" />
      <DataTableSkeletonActionCell />
    </DataTableSkeleton>
  ),
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },

  loaderDeps: ({ search }) => ({
    page: search.page,
    perPage: search.perPage,
    search: search.search,
    name: search.name,
    trashed: search.trashed,
    // The URL keeps the owners as CSV; the contract takes the list, which the
    // querystring serializes back to the same CSV.
    owner: search.owner?.split(','),
    'order-name': search['order-name'],
    'order-link': search['order-link'],
    'order-created-at': search['order-created-at'],
    'order-owner': search['order-owner'],
  }),
  beforeLoad: ({ context, location }) => {
    const hasExplicitPerPage = location.searchStr.includes('perPage')
    const hasExplicitSort = SORT_KEYS.some((key) =>
      location.searchStr.includes(key),
    )

    let customPerPage: number | undefined
    if (!hasExplicitPerPage) {
      customPerPage = resolvePerPageOverride(context.queryClient)
    }

    if (customPerPage !== undefined || !hasExplicitSort) {
      throw redirect({
        to: '/tables',
        search: (prev) => ({
          ...prev,
          ...(customPerPage !== undefined && { perPage: customPerPage }),
          ...(!hasExplicitSort && { 'order-created-at': 'desc' }),
        }),
        replace: true,
      })
    }
  },
  loader: ({ context, deps }) =>
    context.queryClient.query({
      ...tablesQueryOptions(deps),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.tables_page_title }),
})
