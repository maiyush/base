import { createLazyFileRoute } from '@tanstack/react-router'

import { RowFormCreate } from '../-components/row-form-create'

export const Route = createLazyFileRoute('/_private/tables/$slug/row/new')({
  component: RowFormCreate,
})
