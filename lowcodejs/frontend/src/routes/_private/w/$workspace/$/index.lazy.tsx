import { createLazyFileRoute } from '@tanstack/react-router'

import { WorkspaceEntry } from '../../-components/workspace-entry'

export const Route = createLazyFileRoute('/_private/w/$workspace/$/')({
  component: WorkspaceEntry,
})
