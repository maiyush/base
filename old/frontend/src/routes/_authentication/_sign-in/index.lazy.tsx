import { createLazyFileRoute } from '@tanstack/react-router'

import { SignInPage } from '../-components/sign-in'

export const Route = createLazyFileRoute('/_authentication/_sign-in/')({
  component: SignInPage,
})
