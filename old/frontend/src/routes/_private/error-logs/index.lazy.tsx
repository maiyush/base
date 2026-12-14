import { createLazyFileRoute } from '@tanstack/react-router'

import { ErrorLogsTable } from './-components/table'

export const Route = createLazyFileRoute('/_private/error-logs/')({
  component: ErrorLogsTable,
})
