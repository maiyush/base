import { createLazyFileRoute } from '@tanstack/react-router'

import { SetupEmailPage } from '../-components/email'

export const Route = createLazyFileRoute('/setup/email/')({
  component: SetupEmailPage,
})
