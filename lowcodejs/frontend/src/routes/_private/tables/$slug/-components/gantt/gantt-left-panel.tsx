import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react'
import React from 'react'

import { Button } from '#/components/ui/button'
import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

import type { GanttGroup, GanttRow } from './gantt-types'
import { ROW_HEIGHT } from './gantt-types'
import { MemberAvatars } from '../kanban/kanban-card'

type GanttLeftPanelProps = {
  readonly groupedRows: ReadonlyArray<GanttGroup>
  readonly collapsedGroups: ReadonlySet<string>
  readonly onToggleGroup: (groupId: string) => void
  readonly onRowClick: (row: WorkspaceRowShowResponse) => void
  readonly headerHeight: number
}

export function GanttLeftPanel({
  groupedRows,
  collapsedGroups,
  onToggleGroup,
  onRowClick,
  headerHeight,
}: GanttLeftPanelProps): React.JSX.Element {
  return (
    <div
      data-slot="gantt-left-panel"
      data-testid="gantt-left-panel"
      className="w-40 shrink-0 overflow-hidden border-r bg-background sm:w-56"
    >
      <div
        className="border-b bg-muted/30"
        style={{ height: headerHeight }}
      />

      <div>
        {groupedRows.map((group) => {
          const isCollapsed = collapsedGroups.has(group.option.id)
          return (
            <div key={group.option.id}>
              <Button
                type="button"
                variant="ghost"
                aria-expanded={!isCollapsed}
                className="flex w-full items-center justify-start gap-2 rounded-none border-0 border-b border-b-border bg-muted/40 px-3 text-xs font-semibold hover:bg-muted/60"
                style={{ height: ROW_HEIGHT }}
                onClick={() => onToggleGroup(group.option.id)}
              >
                {isCollapsed && (
                  <CaretRightIcon
                    data-icon="inline-start"
                    className="text-muted-foreground"
                  />
                )}
                {!isCollapsed && (
                  <CaretDownIcon
                    data-icon="inline-start"
                    className="text-muted-foreground"
                  />
                )}
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      group.option.color ?? 'var(--muted-foreground)',
                  }}
                />
                <span className="truncate">{group.option.label}</span>
                <span className="ml-auto text-muted-foreground">
                  {group.rows.length}
                </span>
              </Button>

              {!isCollapsed &&
                group.rows.map((ganttRow: GanttRow) => (
                  <Button
                    key={ganttRow.row._id}
                    type="button"
                    variant="ghost"
                    className="flex w-full items-center justify-start gap-1.5 rounded-none border-0 border-b border-b-border px-3 text-left text-xs font-normal hover:bg-muted/30"
                    style={{ height: ROW_HEIGHT }}
                    onClick={() => onRowClick(ganttRow.row)}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {ganttRow.title}
                    </span>
                    {ganttRow.members.length > 0 && (
                      <MemberAvatars
                        members={ganttRow.members}
                        max={2}
                        className="shrink-0"
                        avatarClassName="size-5"
                        fallbackClassName="text-glyph"
                        countClassName="size-5 text-meta"
                      />
                    )}
                  </Button>
                ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
