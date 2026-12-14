import { createLazyFileRoute } from '@tanstack/react-router'

import { PageView } from '../-components/view'

export const Route = createLazyFileRoute('/_private/pages/$slug/')({
  component: PageView,
})
