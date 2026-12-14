import type React from 'react'

import { Badge } from '#/components/ui/badge'
import { cn } from '#/lib/cn'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { RowSelectCheckbox, selectRowLabel } from './row-selection'
import { TableRowActionsMenu } from './table-row-actions-menu'

// The pieces Gallery, Card and Mosaic share on each card: the draft
// badge and the "select + actions menu" pair.

export function RowDraftBadge({
  row,
}: {
  readonly row: WorkspaceRowShowResponse
}): React.ReactNode {
  if (row.status !== 'draft') return null
  return (
    <Badge
      variant="warning"
      className="self-start"
    >
      {m.common_draft()}
    </Badge>
  )
}

export function RowCardActions({
  row,
  index,
  slug,
  table,
  canSelect,
  checkboxClassName,
}: {
  readonly row: WorkspaceRowShowResponse
  /** The position on the page: labels the checkbox when the record has no title. */
  readonly index: number
  readonly slug: string
  readonly table: WorkspaceTableShowResponse | undefined
  readonly canSelect: boolean
  readonly checkboxClassName?: string
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-1">
      {canSelect && (
        <div
          role="presentation"
          onClick={(e) => e.stopPropagation()}
          className={cn('flex items-center', checkboxClassName)}
        >
          <RowSelectCheckbox
            id={row._id}
            label={selectRowLabel(table, row, index)}
          />
        </div>
      )}
      <TableRowActionsMenu
        slug={slug}
        row={row}
        table={table}
      />
    </div>
  )
}
