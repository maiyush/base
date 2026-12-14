import { CaretDoubleDownIcon } from '@phosphor-icons/react'
import React from 'react'

import { Badge } from '#/components/ui/badge'
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from '#/components/ui/progress'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { cn } from '#/lib/cn'
import { BROWSER_TIME_ZONE, formatInstantIn } from '#/lib/i18n'
import { localDaysBetween } from '#/lib/local-calendar'
import { onActivateKey } from '#/lib/popup-keys'
import { m } from '#/paraglide/messages.js'

import type { BarStyle, DragMode, GanttRow } from './gantt-types'
import { MemberAvatars } from '../kanban/kanban-card'

type GanttBarProps = {
  readonly ganttRow: GanttRow
  readonly bar: BarStyle
  readonly barColor: string
  readonly dayWidth: number
  readonly rowHeight: number
  readonly isDragging: boolean
  readonly dragOffsetY: number
  readonly onBarMouseDown: (
    e: React.MouseEvent,
    ganttRow: GanttRow,
    mode: DragMode,
  ) => void
  readonly onBarClick: () => void
  /** Keyboard: arrows move the bar one day, Shift+arrows change the end. */
  readonly onBarShift: (mode: DragMode, deltaDays: number) => void
}

export function GanttBar({
  ganttRow,
  bar,
  barColor,
  dayWidth,
  rowHeight,
  isDragging,
  dragOffsetY,
  onBarMouseDown,
  onBarClick,
  onBarShift,
}: GanttBarProps): React.JSX.Element {
  const barHeight = rowHeight - 8
  const mouseDownPos = React.useRef<{ x: number; y: number } | null>(null)

  const handleMouseDown = (e: React.MouseEvent, mode: DragMode): void => {
    mouseDownPos.current = { x: e.clientX, y: e.clientY }
    onBarMouseDown(e, ganttRow, mode)
  }

  const handleClick = (e: React.MouseEvent): void => {
    // Only opens the dialog if the user did not drag
    if (mouseDownPos.current) {
      const dx = Math.abs(e.clientX - mouseDownPos.current.x)
      const dy = Math.abs(e.clientY - mouseDownPos.current.y)
      if (dx > 3 || dy > 3) {
        e.stopPropagation()
        return
      }
    }
    e.stopPropagation()
    onBarClick()
  }

  // Keyboard dragging: without this the bar got focus and only opened the
  // record, and moving or stretching the task required a mouse.
  const activate = onActivateKey(onBarClick)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    let delta = 0
    if (e.key === 'ArrowLeft') delta = -1
    if (e.key === 'ArrowRight') delta = 1
    if (delta === 0) {
      activate(e)
      return
    }
    e.preventDefault()
    let mode: DragMode = 'move'
    if (e.shiftKey) mode = 'resize-right'
    onBarShift(mode, delta)
  }

  let cursorStyle = 'grab'
  if (isDragging) {
    cursorStyle = 'grabbing'
  }

  let transformStyle: string | undefined = undefined
  if (isDragging) {
    transformStyle = `translateY(${dragOffsetY}px)`
  }

  let progressBorderRadius = '0.125rem 0 0 0.125rem'
  if (ganttRow.progress !== null && ganttRow.progress >= 100) {
    progressBorderRadius = 'inherit'
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div
            data-slot="gantt-bar"
            data-testid="gantt-bar"
            data-gantt-bar
            className={cn(
              'group/bar absolute top-1 rounded-sm shadow-sm transition-shadow',
              isDragging && 'z-lifted shadow-md ring-2 ring-primary/30',
              !isDragging &&
                ganttRow.isOverdue &&
                'ring-2 ring-destructive/70 shadow-[0_0_8px_color-mix(in_oklab,var(--destructive)_50%,transparent)]',
            )}
            style={{
              left: bar.left,
              width: Math.max(bar.width, dayWidth),
              height: barHeight,
              backgroundColor: barColor,
              cursor: cursorStyle,
              transform: transformStyle,
            }}
            role="button"
            tabIndex={0}
            onMouseDown={(e) => handleMouseDown(e, 'move')}
            onClick={handleClick}
            onKeyDown={handleKeyDown}
          />
        }
      >
        {ganttRow.progress !== null && ganttRow.progress > 0 && (
          <div
            className="absolute inset-y-0 left-0 rounded-l-sm bg-black/20"
            style={{
              width: `${Math.min(ganttRow.progress, 100)}%`,
              borderRadius: progressBorderRadius,
            }}
          />
        )}

        <span className="pointer-events-none relative z-cover block truncate px-4 text-caption font-medium leading-7 text-white">
          {ganttRow.title}
          {ganttRow.progress !== null && (
            <span className="ml-1 opacity-80">({ganttRow.progress}%)</span>
          )}
        </span>

        <div
          role="presentation"
          className="absolute inset-y-0 left-0 z-raised w-3 cursor-col-resize"
          onMouseDown={(e) => {
            e.stopPropagation()
            handleMouseDown(e, 'resize-left')
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="absolute inset-y-1 left-0.5 w-1 rounded-full bg-white/0 transition-colors group-hover/bar:bg-white/60" />
        </div>
        <div
          role="presentation"
          className="absolute inset-y-0 right-0 z-raised w-3 cursor-col-resize"
          onMouseDown={(e) => {
            e.stopPropagation()
            handleMouseDown(e, 'resize-right')
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="absolute inset-y-1 right-0.5 w-1 rounded-full bg-white/0 transition-colors group-hover/bar:bg-white/60" />
        </div>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={4}
        className="relative max-w-64 overflow-visible rounded-md bg-popover px-3 py-1.5 text-popover-foreground shadow-lg"
      >
        <div className="flex flex-col gap-1.5">
          <p className="font-medium text-sm">{ganttRow.title}</p>

          {ganttRow.start && (
            <p className="text-xs text-muted-foreground">
              {formatInstantIn(ganttRow.start, 'dd/MM/yyyy', BROWSER_TIME_ZONE)}
              {ganttRow.end &&
                ` a ${formatInstantIn(ganttRow.end, 'dd/MM/yyyy', BROWSER_TIME_ZONE)}`}
              {ganttRow.end && (
                <span className="ml-1">
                  {m.views_gantt_bar_days({
                    value: localDaysBetween(ganttRow.start, ganttRow.end),
                  })}
                </span>
              )}
            </p>
          )}

          {ganttRow.status && (
            <div className="flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                style={{
                  backgroundColor:
                    ganttRow.status.color ?? 'var(--muted-foreground)',
                }}
              />
              <span className="text-xs">{ganttRow.status.label}</span>
            </div>
          )}

          {ganttRow.progress !== null && (
            <Progress
              value={Math.min(ganttRow.progress, 100)}
              className="flex-row items-center gap-2"
            >
              <ProgressTrack className="h-1.5 flex-1">
                <ProgressIndicator />
              </ProgressTrack>
              <span className="text-meta text-muted-foreground">
                {ganttRow.progress}%
              </span>
            </Progress>
          )}

          {ganttRow.members.length > 0 && (
            <MemberAvatars
              members={ganttRow.members}
              max={5}
              avatarSize="sm"
              countClassName="text-xs"
            />
          )}

          {ganttRow.dependencyIds.length > 0 && (
            <p className="text-meta text-muted-foreground">
              {m.views_gantt_bar_dependencies({
                count: ganttRow.dependencyIds.length,
              })}
            </p>
          )}

          {ganttRow.isOverdue && (
            <Badge variant="destructive">{m.views_gantt_bar_overdue()}</Badge>
          )}
        </div>
        <CaretDoubleDownIcon className="absolute -bottom-2.5 left-1/2 size-5 -translate-x-1/2 text-popover-foreground/60" />
      </TooltipContent>
    </Tooltip>
  )
}
