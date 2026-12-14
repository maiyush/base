import { createFileRoute } from '@tanstack/react-router'

import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/setup/database/')({
  head: createRouteHead({ title: m.setup_database_page_title }),
})
