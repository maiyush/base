import React from 'react'

import { Badge } from '#/components/ui/badge'
import type { FieldMap, KanbanEditTarget } from '#/lib/kanban-helpers'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

import { KanbanCard } from './kanban-card'

export function KanbanUnassignedColumn({
  rows,
  fields,
  onSelectRow,
  onFieldClick,
}: {
  readonly rows: ReadonlyArray<WorkspaceRowShowResponse>
  readonly fields: FieldMap
  readonly onSelectRow: (row: WorkspaceRowShowResponse) => void
  readonly onFieldClick?: (
    row: WorkspaceRowShowResponse,
    field: KanbanEditTarget,
  ) => void
}): React.JSX.Element | null {
  if (rows.length === 0) return null

  return (
    <section
      data-slot="kanban-unassigned-column"
      data-testid="kanban-unassigned-column"
      className="w-72 shrink-0 snap-start rounded-md border bg-muted/40 overflow-hidden flex flex-col h-full min-h-0"
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="text-base font-semibold">
          {m.views_kanban_unassigned_column_no_list()}
        </div>
        <Badge variant="outline">{rows.length}</Badge>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 px-4 pb-4 pt-3 flex-1 min-h-0 overflow-y-auto kanban-scroll">
        {rows.map((row) => (
          <KanbanCard
            key={row._id}
            row={row}
            fields={fields}
            onClick={() => onSelectRow(row)}
            onFieldClick={(field) => onFieldClick?.(row, field)}
          />
        ))}
      </div>
    </section>
  )
}
