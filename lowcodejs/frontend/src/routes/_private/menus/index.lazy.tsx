import { createLazyFileRoute } from '@tanstack/react-router'

import { MenusTable } from './-components/table'

export const Route = createLazyFileRoute('/_private/menus/')({
  component: MenusTable,
})
