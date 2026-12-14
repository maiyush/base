import { createFileRoute, redirect } from '@tanstack/react-router'

import { NotFoundPage } from '#/components/common/not-found-page'
import { menuQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import {
  legacyEditRedirectSearch,
  validateLegacyEditSearch,
} from '#/lib/legacy-edit-search'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { MenuFieldsUpdateSkeleton } from '../-components/menu-fields-update-skeleton'

export const Route = createFileRoute('/_private/menus/$menuId/')({
  staticData: { focus: true },
  validateSearch: validateLegacyEditSearch,
  beforeLoad: ({ location, params }) => {
    // Old links opened the edit form here with `?mode=edit`; edit now has its
    // own URL.
    const editSearch = legacyEditRedirectSearch(location.search)
    if (!editSearch) return
    throw redirect({
      to: '/menus/$menuId/edit',
      params,
      search: editSearch,
      replace: true,
    })
  },
  pendingComponent: MenuFieldsUpdateSkeleton,
  notFoundComponent: NotFoundPage,
  loader: ({ context, params }) =>
    loadOrNotFound(
      context.queryClient.query({
        ...menuQueryOptions(params.menuId),
        staleTime: 'static',
      }),
    ),
  head: ({ loaderData, matches }) =>
    buildRouteHead(
      { matches },
      { title: loaderData?.name ?? m.menus_detail_page_title_fallback() },
    ),
})
