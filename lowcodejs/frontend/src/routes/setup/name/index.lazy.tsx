import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupNamePage } from '../-components/name'

export const Route = createLazyFileRoute('/setup/name/')({
  component: SetupNamePage,
})
