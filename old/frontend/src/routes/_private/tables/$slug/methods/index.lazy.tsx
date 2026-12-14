import { createLazyFileRoute } from '@tanstack/react-router'

import { TableMethods } from '../-components/methods'

export const Route = createLazyFileRoute('/_private/tables/$slug/methods/')({
  component: TableMethods,
})
