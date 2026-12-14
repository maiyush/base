import { createFileRoute } from '@tanstack/react-router'

import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { UpdateProfileFormSkeleton } from './-components/profile-fields-skeleton'
import { validateProfileSearch } from './-search'

export const Route = createFileRoute('/_private/profile/')({
  validateSearch: validateProfileSearch,
  loader: async ({ context }) => {
    const [profile] = await Promise.all([
      context.queryClient.query({
        ...profileQueryOptions(),
        staleTime: 'static',
      }),
      context.queryClient.query({
        ...userMetadataGroupsQueryOptions(),
        staleTime: 'static',
      }),
    ])
    return profile
  },
  pendingComponent: UpdateProfileFormSkeleton,
  head: createRouteHead({ title: m.profile_page_title }),
})
