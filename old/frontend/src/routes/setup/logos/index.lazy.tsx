import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupLogosPage } from '../-components/logos'

export const Route = createLazyFileRoute('/setup/logos/')({
  component: SetupLogosPage,
})
