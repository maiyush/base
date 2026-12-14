import { createLazyFileRoute } from '@tanstack/react-router'

import { ErrorLogDetail } from '../-components/detail'

export const Route = createLazyFileRoute('/_private/error-logs/$errorLogId/')({
  component: ErrorLogDetail,
})
