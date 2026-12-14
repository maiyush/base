import { createLazyFileRoute } from '@tanstack/react-router'

import { FieldFormEdit } from '../../-components/field-form-edit'

export const Route = createLazyFileRoute(
  '/_private/tables/$slug/field/$fieldId/edit',
)({
  component: FieldFormEdit,
})
