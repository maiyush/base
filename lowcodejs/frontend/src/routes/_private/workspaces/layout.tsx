import { Outlet, createFileRoute } from '@tanstack/react-router'

import { AREA_CAPABILITY } from '#/lib/entity'
import { requireAreaCapability } from '#/lib/menu/require-area'

// Guard for the whole area, in the layout and not in each child route: a new route is born
// protected by being here (`_standards/frontend.md` §3.4;
// _doc-lib/tanstack-router.md#guide/authenticated-routes). `/workspaces` lives
// outside the workspace tree: whoever does not pass goes back to the root.
export const Route = createFileRoute('/_private/workspaces')({
  beforeLoad: ({ context }) =>
    requireAreaCapability(
      context.queryClient,
      AREA_CAPABILITY.MANAGE_WORKSPACE,
      '/',
    ),
  // The guard keeps this layout `pending` while the child loads, and its
  // pending would be the generic `RoutePending`: drawing the `Outlet` lets the
  // child's own `pendingComponent` (the list skeleton) show (CMP-14).
  pendingComponent: Outlet,
})
