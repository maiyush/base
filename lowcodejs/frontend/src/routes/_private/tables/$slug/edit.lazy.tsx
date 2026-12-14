import { createLazyFileRoute } from '@tanstack/react-router'

import { TableFormEdit } from './-components/table-form-edit'

export const Route = createLazyFileRoute('/_private/tables/$slug/edit')({
  component: TableFormEdit,
})
