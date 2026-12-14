import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { menuQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { MenuFieldsUpdateSkeleton } from '../-components/menu-fields-update-skeleton'

export const Route = createFileRoute('/_private/menus/$menuId/edit')({
  staticData: { focus: true },
  pendingComponent: MenuFieldsUpdateSkeleton,
  notFoundComponent: NotFoundPage,
  loader: async ({ context, params }) => {
    const menu = await loadOrNotFound(
      context.queryClient.query({
        ...menuQueryOptions(params.menuId),
        staleTime: 'static',
      }),
    )

    // A trashed menu has no edit form: the backend refuses the PATCH
    // (`update` filters `trashed: false`), so the URL falls back to the detail.
    if (menu.trashed) {
      throw redirect({ to: '/menus/$menuId', params, replace: true })
    }

    return menu
  },
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      {
        title: m.menus_edit_page_title({
          name: loaderData?.name ?? m.menus_edit_page_title_fallback(),
        }),
      },
    ),
})
