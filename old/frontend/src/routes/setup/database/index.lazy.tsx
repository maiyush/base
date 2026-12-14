import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupDatabasePage } from '../-components/database'

export const Route = createLazyFileRoute('/setup/database/')({
  component: SetupDatabasePage,
})
