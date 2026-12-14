import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import {
  DataTableSkeleton,
  DataTableSkeletonActionCell,
  DataTableSkeletonCell,
} from '#/components/common/table'
import { errorLogsQueryOptions } from '#/integrations/tanstack-query/queries/logger'
import { redirectToPerPageOverride } from '#/lib/list-per-page'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { errorLogListParams, validateErrorLogsSearch } from './-search'

const defaultSearch = { page: 1 }

export const Route = createFileRoute('/_private/error-logs/')({
  validateSearch: validateErrorLogsSearch,
  search: {
    middlewares: [stripSearchParams(defaultSearch)],
  },
  pendingComponent: () => (
    <DataTableSkeleton
      headers={[
        m.common_date(),
        m.common_status(),
        m.common_user(),
        m.error_logs_table_errors_method(),
        m.error_logs_table_errors_message(),
        m.error_logs_table_errors_cause(),
        'URL',
      ]}
    >
      <DataTableSkeletonCell width="w-40" />
      <DataTableSkeletonCell
        width="w-12"
        height="h-6"
        rounded="rounded-full"
      />
      <DataTableSkeletonCell width="w-32" />
      <DataTableSkeletonCell
        width="w-14"
        height="h-6"
        rounded="rounded-full"
      />
      <DataTableSkeletonCell width="w-56" />
      <DataTableSkeletonCell width="w-32" />
      <DataTableSkeletonCell width="w-40" />
      <DataTableSkeletonActionCell />
    </DataTableSkeleton>
  ),
  loaderDeps: ({ search }) => errorLogListParams(search),

  beforeLoad: ({ context, location }) => {
    redirectToPerPageOverride(context.queryClient, location, '/error-logs')
  },
  loader: ({ context, deps }) =>
    context.queryClient.query({
      ...errorLogsQueryOptions(deps),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.error_logs_page_title }),
})
