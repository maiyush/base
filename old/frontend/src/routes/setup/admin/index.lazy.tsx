import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupAdminPage } from '../-components/admin'

export const Route = createLazyFileRoute('/setup/admin/')({
  component: SetupAdminPage,
})
