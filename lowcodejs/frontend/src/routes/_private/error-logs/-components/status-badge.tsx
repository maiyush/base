import React from 'react'

import { Badge } from '#/components/ui/badge'
import { httpStatusBadge } from '#/lib/status-badge'

export function StatusBadge({
  status,
}: {
  readonly status: number
}): React.JSX.Element {
  return (
    <Badge
      variant={httpStatusBadge(status)}
      className="font-semibold"
    >
      {status}
    </Badge>
  )
}
