import { createLazyFileRoute } from '@tanstack/react-router'

import { LogDetail } from '../-components/detail'

export const Route = createLazyFileRoute('/_private/logs/$logId/')({
  component: LogDetail,
})
