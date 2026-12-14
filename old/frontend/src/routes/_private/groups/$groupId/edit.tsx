import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { groupQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { isSystemGroup } from '#/lib/labels'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { GroupFieldsUpdateSkeleton } from '../-components/group-fields-update-skeleton'

export const Route = createFileRoute('/_private/groups/$groupId/edit')({
  staticData: { focus: true },
  pendingComponent: GroupFieldsUpdateSkeleton,
  notFoundComponent: NotFoundPage,
  loader: async ({ context, params }) => {
    const group = await loadOrNotFound(
      context.queryClient.query({
        ...groupQueryOptions(params.groupId),
        staleTime: 'static',
      }),
    )

    // No edit form for a trashed group (the PATCH filters `trashed: false`)
    // nor for a system group (`SYSTEM_GROUP_PROTECTED`): the URL falls back
    // to the detail.
    if (group.trashed || isSystemGroup(group)) {
      throw redirect({ to: '/groups/$groupId', params, replace: true })
    }

    return group
  },
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.groups_edit_page_title({
          name: loaderData?.name ?? m.groups_edit_page_title_fallback(),
        }),
      },
    ),
})
