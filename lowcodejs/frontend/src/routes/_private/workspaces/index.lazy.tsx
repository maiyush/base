import { createLazyFileRoute } from '@tanstack/react-router'

import { WorkspacesView } from './-components/view'

export const Route = createLazyFileRoute('/_private/workspaces/')({
  component: WorkspacesView,
})
