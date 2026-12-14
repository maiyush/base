import { createLazyFileRoute } from '@tanstack/react-router'

import { ToolsView } from './-components/view'

export const Route = createLazyFileRoute('/_private/tools/')({
  component: ToolsView,
})
