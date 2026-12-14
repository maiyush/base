import { createLazyFileRoute } from '@tanstack/react-router'

import { FieldDetail } from '../../-components/field-detail'

export const Route = createLazyFileRoute(
  '/_private/tables/$slug/field/$fieldId/',
)({
  component: FieldDetail,
})
