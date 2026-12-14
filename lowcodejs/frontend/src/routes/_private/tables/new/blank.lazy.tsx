import { createLazyFileRoute } from '@tanstack/react-router'

import { TableFormCreate } from '../-components/form-create'

export const Route = createLazyFileRoute('/_private/tables/new/blank')({
  component: TableFormCreate,
})
