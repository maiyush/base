import type { Icon } from '@phosphor-icons/react'
import type * as React from 'react'

import {
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
} from '#/components/common/empty-state'
import type { EmptyStateReason } from '#/components/common/empty-state'

type DataTableEmptyProps = {
  readonly title?: React.ReactNode
  /** Alias of `title`, kept for the callers that pass `message`. */
  readonly message?: React.ReactNode
  readonly description?: React.ReactNode
  readonly icon?: Icon
  readonly reason?: EmptyStateReason
  /** The action that resolves the empty state ("+ Novo registro"). */
  readonly children?: React.ReactNode
  readonly className?: string
}

/**
 * The empty state of the lists: icon, title, description and, when present, the
 * action. It was a loose line of gray text in the middle of the grid, without
 * saying what to do next.
 */
export function DataTableEmpty({
  title,
  message,
  description,
  icon,
  reason,
  children,
  className,
}: DataTableEmptyProps): React.JSX.Element {
  return (
    <EmptyState
      data-testid="data-table-empty"
      reason={reason}
      icon={icon}
      className={className}
    >
      <EmptyStateTitle>{title ?? message}</EmptyStateTitle>
      {description && (
        <EmptyStateDescription>{description}</EmptyStateDescription>
      )}
      {children && <EmptyStateActions>{children}</EmptyStateActions>}
    </EmptyState>
  )
}
