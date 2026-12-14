import { createLazyFileRoute } from '@tanstack/react-router'

import { RowDetail } from '../../-components/row-detail'

export const Route = createLazyFileRoute('/_private/tables/$slug/row/$rowId/')({
  component: RowDetail,
})
