import { createLazyFileRoute } from '@tanstack/react-router'

import { GroupsTable } from './-components/table'

export const Route = createLazyFileRoute('/_private/groups/')({
  component: GroupsTable,
})
