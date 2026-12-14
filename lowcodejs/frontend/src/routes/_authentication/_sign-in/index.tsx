import { createFileRoute } from '@tanstack/react-router'

import { createRouteHead } from '#/lib/page-head'
import { validateRedirectSearch } from '#/lib/redirect-search'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_authentication/_sign-in/')({
  validateSearch: validateRedirectSearch,
  head: createRouteHead({ title: m.auth_sign_in_page_title }),
})
