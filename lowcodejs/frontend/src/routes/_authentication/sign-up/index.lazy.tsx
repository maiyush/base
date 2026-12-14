import { createLazyFileRoute } from '@tanstack/react-router'

import { SignUpPage } from '../-components/sign-up'

export const Route = createLazyFileRoute('/_authentication/sign-up/')({
  component: SignUpPage,
})
