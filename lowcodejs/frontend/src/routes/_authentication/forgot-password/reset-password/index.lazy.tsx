import { createLazyFileRoute } from '@tanstack/react-router'

import { ResetPasswordPage } from '../../-components/reset-password'

export const Route = createLazyFileRoute(
  '/_authentication/forgot-password/reset-password/',
)({
  component: ResetPasswordPage,
})
