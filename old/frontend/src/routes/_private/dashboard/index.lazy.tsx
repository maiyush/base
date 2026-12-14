import { createLazyFileRoute } from '@tanstack/react-router'

import { RoutePending } from '#/components/common/route-status'

// Never renders: the `index.tsx` `beforeLoad` redirects to the module.
export const Route = createLazyFileRoute('/_private/dashboard/')({
  component: RoutePending,
})
