import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { groupQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import {
  legacyEditRedirectSearch,
  validateLegacyEditSearch,
} from '#/lib/legacy-edit-search'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { GroupFieldsUpdateSkeleton } from '../-components/group-fields-update-skeleton'

export const Route = createFileRoute('/_private/groups/$groupId/')({
  staticData: { focus: true },
  validateSearch: validateLegacyEditSearch,
  beforeLoad: ({ location, params }) => {
    // Old links opened the edit form here with `?mode=edit`; edit now has its
    // own URL.
    const editSearch = legacyEditRedirectSearch(location.search)
    if (!editSearch) return
    throw redirect({
      to: '/groups/$groupId/edit',
      params,
      search: editSearch,
      replace: true,
    })
  },
  pendingComponent: GroupFieldsUpdateSkeleton,
  notFoundComponent: NotFoundPage,
  loader: ({ context, params }) =>
    loadOrNotFound(
      context.queryClient.query({
        ...groupQueryOptions(params.groupId),
        staleTime: 'static',
      }),
    ),
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      { title: loaderData?.name ?? m.common_group() },
    ),
})
