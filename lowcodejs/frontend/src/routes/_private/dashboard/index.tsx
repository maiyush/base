import { createFileRoute, redirect } from '@tanstack/react-router'

import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { findExtension } from '#/lib/extensions-registry'
import { DEFAULT_ROUTE } from '#/lib/menu/menu-access-permissions'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

/**
 * The real panel is the `apps/dashboard` module, which reads
 * `GET /e/apps/dashboard/stats`. This screen drew made-up numbers
 * (12 tables, 45 users) from a `mock-data.ts`; the old address leads to the
 * module, which has a guard and real data.
 *
 * The module is only visible to whoever the manifest lets see it (`permissions.view`), and
 * `/extensions/active` already comes filtered by that. Whoever does not see it goes to the
 * home route, like the other denied areas, and not to a "not found"
 * titled "Modulo" (RT-02).
 */
export const Route = createFileRoute('/_private/dashboard/')({
  beforeLoad: async ({ context }) => {
    const active = await context.queryClient.query({
      ...activeExtensionsQueryOptions(),
      staleTime: 'static',
    })
    if (!findExtension(active, 'apps', 'dashboard'))
      throw redirect({ to: DEFAULT_ROUTE, replace: true })

    throw redirect({
      to: '/e/$package/$id',
      params: { package: 'apps', id: 'dashboard' },
      replace: true,
    })
  },
  head: createRouteHead({ title: m.app_dashboard_page_title }),
})
