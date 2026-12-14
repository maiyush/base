import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import {
  DataTableSkeleton,
  DataTableSkeletonActionCell,
  DataTableSkeletonCell,
} from '#/components/common/table'
import { logsQueryOptions } from '#/integrations/tanstack-query/queries/logger'
import { redirectToPerPageOverride } from '#/lib/list-per-page'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { logListParams, validateLogsSearch } from './-search'

const defaultSearch = { page: 1 }

export const Route = createFileRoute('/_private/logs/')({
  validateSearch: validateLogsSearch,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  pendingComponent: () => (
    <DataTableSkeleton
      headers={[
        m.common_date(),
        m.common_user(),
        m.logs_table_history_action(),
        m.logs_table_history_object_type(),
        m.logs_table_history_object(),
        'URL',
      ]}
    >
      <DataTableSkeletonCell width="w-40" />
      <DataTableSkeletonCell width="w-32" />
      <DataTableSkeletonCell
        width="w-24"
        height="h-6"
        rounded="rounded-full"
      />
      <DataTableSkeletonCell
        width="w-20"
        height="h-6"
        rounded="rounded-full"
      />
      <DataTableSkeletonCell width="w-32" />
      <DataTableSkeletonCell width="w-56" />
      <DataTableSkeletonActionCell />
    </DataTableSkeleton>
  ),
  loaderDeps: ({ search }) => logListParams(search),

  beforeLoad: ({ context, location }) => {
    redirectToPerPageOverride(context.queryClient, location, '/logs')
  },
  loader: ({ context, deps }) =>
    context.queryClient.query({
      ...logsQueryOptions(deps),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.logs_page_title }),
})
