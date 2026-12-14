import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { userQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { UserFieldsUpdateSkeleton } from '../-components/user-fields-update-skeleton'

export const Route = createFileRoute('/_private/users/$userId/edit')({
  staticData: { focus: true },
  pendingComponent: UserFieldsUpdateSkeleton,
  notFoundComponent: NotFoundPage,
  loader: async ({ context, params }) => {
    const [user] = await Promise.all([
      loadOrNotFound(
        context.queryClient.query({
          ...userQueryOptions(params.userId),
          staleTime: 'static',
        }),
      ),
      context.queryClient.query({
        ...userMetadataGroupsQueryOptions(),
        staleTime: 'static',
      }),
    ])

    // A trashed user has no edit form: the backend refuses the PATCH
    // (`update` filters `trashed: false`), so the URL falls back to the detail.
    if (user.trashed) {
      throw redirect({ to: '/users/$userId', params, replace: true })
    }

    return user
  },
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.users_edit_page_title({
          name: loaderData?.name ?? m.users_edit_page_title_fallback(),
        }),
      },
    ),
})
