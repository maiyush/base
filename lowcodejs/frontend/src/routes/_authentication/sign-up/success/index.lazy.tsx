import { createLazyFileRoute } from '@tanstack/react-router'

import { SignUpSuccessPage } from '../../-components/sign-up-success'

export const Route = createLazyFileRoute('/_authentication/sign-up/success/')({
  component: SignUpSuccessPage,
})
