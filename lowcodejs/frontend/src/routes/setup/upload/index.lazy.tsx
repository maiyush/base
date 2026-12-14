import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupUploadPage } from '../-components/upload'

export const Route = createLazyFileRoute('/setup/upload/')({
  component: SetupUploadPage,
})
