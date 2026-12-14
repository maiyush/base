import { createLazyFileRoute } from '@tanstack/react-router'

import { TablesTable } from './-components/table'

export const Route = createLazyFileRoute('/_private/tables/')({
  component: TablesTable,
})
