import { createLazyFileRoute } from '@tanstack/react-router'

import { FieldFormCreate } from '../-components/field-form-create'

export const Route = createLazyFileRoute('/_private/tables/$slug/field/new')({
  component: FieldFormCreate,
})
