import { createLazyFileRoute } from '@tanstack/react-router'

import { TableDetail } from '../-components/detail'

export const Route = createLazyFileRoute('/_private/tables/$slug/detail/')({
  component: TableDetail,
})
