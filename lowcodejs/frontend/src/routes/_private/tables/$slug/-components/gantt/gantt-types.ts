import type { getMembersFromRow } from '#/lib/kanban-helpers'
import type {
  WorkspaceFieldDropdownResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

export const ZOOM_LEVELS = ['day', 'week', 'month'] as const
export type ZoomLevel = (typeof ZOOM_LEVELS)[number]

export const DAY_WIDTH: Record<ZoomLevel, number> = {
  day: 40,
  week: 18,
  month: 6,
}

export type GanttRow = {
  readonly row: WorkspaceRowShowResponse
  readonly title: string
  readonly start: Date | null
  readonly end: Date | null
  readonly status: {
    readonly id: string
    readonly label: string
    readonly color: string | null
  } | null
  readonly members: ReturnType<typeof getMembersFromRow>
  readonly progress: number | null
  readonly dependencyIds: Array<string>
  readonly isOverdue: boolean
}

export type DragMode = 'move' | 'resize-left' | 'resize-right'

export type DragState = {
  readonly rowId: string
  readonly mode: DragMode
  readonly startX: number
  readonly startY: number
  readonly originalStart: Date
  readonly originalEnd: Date
  readonly originalGroupId: string | null
}

export type CreateDragState = {
  readonly groupOptionId: string
  readonly startX: number
  readonly currentX: number
  readonly timelineLeft: number
  readonly rowTop: number
  readonly rowHeight: number
}

export type GanttGroup = {
  readonly option: WorkspaceFieldDropdownResponse
  readonly rows: Array<GanttRow>
}

/** Horizontal position of a bar on the timeline, in px. */
export type BarStyle = {
  readonly left: number
  readonly width: number
}

/** Where the row is (y, in px) and its bar, if it has dates. */
export type RowPosition = {
  readonly y: number
  readonly bar: BarStyle | null
}

export type GroupYRange = {
  readonly optionId: string
  readonly yStart: number
  readonly yEnd: number
}

export const ROW_HEIGHT = 36
