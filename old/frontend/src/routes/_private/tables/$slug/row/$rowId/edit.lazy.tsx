import { createLazyFileRoute } from '@tanstack/react-router'

import { RowFormEdit } from '../../-components/row-form-edit'

export const Route = createLazyFileRoute(
  '/_private/tables/$slug/row/$rowId/edit',
)({
  component: RowFormEdit,
})
