import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/users/new')({
  pendingComponent: () => <FormShellSkeleton fields={5} />,
  staticData: { focus: true },
  // The definition of the metadata groups draws the fields of the form.
  loader: ({ context }) =>
    context.queryClient.query({
      ...userMetadataGroupsQueryOptions(),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.users_new_page_title }),
})
