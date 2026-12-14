import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { requireMaster } from '#/lib/menu/require-area'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/user-metadata-groups/')({
  pendingComponent: () => <FormShellSkeleton fields={3} />,
  beforeLoad: ({ context }) => requireMaster(context.queryClient),
  loader: ({ context }) =>
    context.queryClient.query({
      ...userMetadataGroupsQueryOptions(),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.user_metadata_groups_page_title }),
})
