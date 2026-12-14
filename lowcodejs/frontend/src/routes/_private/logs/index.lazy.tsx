import { createLazyFileRoute } from '@tanstack/react-router'

import { LogsTable } from './-components/table'

export const Route = createLazyFileRoute('/_private/logs/')({
  component: LogsTable,
})
