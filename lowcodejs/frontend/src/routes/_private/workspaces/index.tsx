import { createFileRoute } from '@tanstack/react-router'

import {
  DataTableSkeleton,
  DataTableSkeletonCell,
} from '#/components/common/table'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/workspaces/')({
  loader: ({ context }) =>
    context.queryClient.query({
      ...workspacesQueryOptions(),
      staleTime: 'static',
    }),
  pendingComponent: () => (
    <DataTableSkeleton
      headers={[
        m.common_name(),
        m.workspaces_column_identifier(),
        m.common_description(),
      ]}
    >
      <DataTableSkeletonCell width="w-37.5" />
      <DataTableSkeletonCell width="w-25" />
      <DataTableSkeletonCell width="w-62.5" />
    </DataTableSkeleton>
  ),
  head: createRouteHead({ title: m.workspaces_page_title }),
})
