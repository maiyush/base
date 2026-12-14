import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupPagingPage } from '../-components/paging'

export const Route = createLazyFileRoute('/setup/paging/')({
  component: SetupPagingPage,
})
