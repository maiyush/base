import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupStoragePage } from '../-components/storage'

export const Route = createLazyFileRoute('/setup/storage/')({
  component: SetupStoragePage,
})
