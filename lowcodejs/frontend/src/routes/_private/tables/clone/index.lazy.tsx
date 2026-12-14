import { createLazyFileRoute } from '@tanstack/react-router'

import { TableFormClone } from '../-components/form-clone'

export const Route = createLazyFileRoute('/_private/tables/clone/')({
  component: TableFormClone,
})
