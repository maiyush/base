import { createFileRoute } from '@tanstack/react-router'

import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_authentication/forgot-password/')({
  head: createRouteHead({ title: m.auth_forgot_password_page_title }),
})
