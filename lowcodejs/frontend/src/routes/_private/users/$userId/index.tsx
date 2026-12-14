import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { userQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { userMetadataGroupsQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import {
  legacyEditRedirectSearch,
  validateLegacyEditSearch,
} from '#/lib/legacy-edit-search'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { UserFieldsUpdateSkeleton } from '../-components/user-fields-update-skeleton'

export const Route = createFileRoute('/_private/users/$userId/')({
  staticData: { focus: true },
  validateSearch: validateLegacyEditSearch,
  beforeLoad: ({ location, params }) => {
    // Old links opened the edit form here with `?mode=edit`; edit now has its
    // own URL.
    const editSearch = legacyEditRedirectSearch(location.search)
    if (!editSearch) return
    throw redirect({
      to: '/users/$userId/edit',
      params,
      search: editSearch,
      replace: true,
    })
  },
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
    return user
  },
  head: ({ loaderData, matches }) =>
    buildRouteHead({ matches }, { title: loaderData?.name ?? m.common_user() }),
})
