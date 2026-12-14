import { createFileRoute } from '@tanstack/react-router'

import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/setup/admin/')({
  head: createRouteHead({ title: m.setup_admin_page_title }),
})
