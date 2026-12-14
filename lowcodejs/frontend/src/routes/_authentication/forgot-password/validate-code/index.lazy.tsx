import { createLazyFileRoute } from '@tanstack/react-router'

import { ValidateCodePage } from '../../-components/validate-code'

export const Route = createLazyFileRoute(
  '/_authentication/forgot-password/validate-code/',
)({
  component: ValidateCodePage,
})
