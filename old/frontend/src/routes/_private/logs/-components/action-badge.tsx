import React from 'react'

import { Badge } from '#/components/ui/badge'
import { LOGGER_ACTION_LABEL } from '#/lib/labels'

import { ACTION_META } from './constants'
import type { ActionType } from './constants'

export function ActionBadge({
  action,
}: {
  readonly action: ActionType
}): React.JSX.Element {
  const meta = ACTION_META[action]
  const Icon = meta.icon
  return (
    <Badge
      variant={meta.variant}
      className="font-semibold"
    >
      <Icon data-icon="inline-start" />
      {LOGGER_ACTION_LABEL[action]()}
    </Badge>
  )
}
