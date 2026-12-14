import { createFileRoute } from '@tanstack/react-router'

import { requirePrivileged } from '#/lib/menu/require-area'

// Guard for the whole area, in the layout and not in each child route: a new route is born
// protected by being here (`_standards/frontend.md` §3.4;
// _doc-lib/tanstack-router.md#guide/authenticated-routes). Same rule as the
// backend (`RoleMiddleware`): without it the screen loads and the API answers 403.
export const Route = createFileRoute('/_private/error-logs')({
  beforeLoad: ({ context }) => requirePrivileged(context.queryClient),
})
