import { createFileRoute } from '@tanstack/react-router'

import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/setup/storage/')({
  head: createRouteHead({ title: m.setup_storage_page_title }),
})
