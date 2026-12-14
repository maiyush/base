import { createFileRoute } from '@tanstack/react-router'

import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_authentication/sign-up/')({
  head: createRouteHead({ title: m.auth_sign_up_page_title }),
})
