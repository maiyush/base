import { createLazyFileRoute } from '@tanstack/react-router'

import { TableRowsView } from './-components/table-view'

export const Route = createLazyFileRoute('/_private/tables/$slug/')({
  component: TableRowsView,
})
