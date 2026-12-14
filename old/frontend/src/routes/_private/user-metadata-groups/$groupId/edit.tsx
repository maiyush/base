import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { NotFoundPage } from '#/components/common/not-found-page'
import { userMetadataGroupQueryOptions } from '#/integrations/tanstack-query/queries/user-metadata-group'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { requireMaster } from '#/lib/menu/require-area'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute(
  '/_private/user-metadata-groups/$groupId/edit',
)({
  staticData: { focus: true },
  beforeLoad: ({ context }) => requireMaster(context.queryClient),
  pendingComponent: () => <FormShellSkeleton fields={3} />,
  notFoundComponent: NotFoundPage,
  loader: ({ context, params }) =>
    loadOrNotFound(
      context.queryClient.query({
        ...userMetadataGroupQueryOptions(params.groupId),
        staleTime: 'static',
      }),
    ),
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.user_metadata_groups_edit_page_title({
          name:
            loaderData?.name ??
            m.user_metadata_groups_edit_page_title_fallback(),
        }),
      },
    ),
})
