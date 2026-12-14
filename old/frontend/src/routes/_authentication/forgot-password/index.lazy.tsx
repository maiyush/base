import { createLazyFileRoute } from '@tanstack/react-router'

import { ForgotPasswordPage } from '../-components/forgot-password'

export const Route = createLazyFileRoute('/_authentication/forgot-password/')({
  component: ForgotPasswordPage,
})
