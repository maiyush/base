import React from 'react'

import { writeFieldDate } from '#/lib/date-only'
import { targetHTMLElement } from '#/lib/dom-target'
import type { FieldMap } from '#/lib/kanban-helpers'
import { shiftLocalDate } from '#/lib/local-calendar'
import { m } from '#/paraglide/messages.js'
import type { RowPayload, WorkspaceRowShowResponse } from '@lowcodejs/shared'

import { ROW_HEIGHT } from './gantt-types'
import type {
  CreateDragState,
  DragMode,
  DragState,
  GanttRow,
  GroupYRange,
  RowPosition,
} from './gantt-types'

/** The group of tasks without a list: the Gantt "Sem grupo" row. */
export const NO_GROUP_ID = '__none__'

type UseBarDragOptions = {
  readonly dayWidth: number
  readonly fields: FieldMap
  readonly groupYRanges: ReadonlyArray<GroupYRange>
  readonly rowPositionMap: ReadonlyMap<string, RowPosition>
  readonly onCommit: (
    rowId: string,
    updateData: RowPayload,
    optimistic: (
      prev: Array<WorkspaceRowShowResponse>,
    ) => Array<WorkspaceRowShowResponse>,
  ) => Promise<void>
}

type UseBarDragReturn = {
  readonly dragState: DragState | null
  readonly dragDelta: number
  readonly dragDeltaY: number
  readonly handleBarMouseDown: (
    e: React.MouseEvent,
    ganttRow: GanttRow,
    mode: DragMode,
  ) => void
  /** The keyboard equivalent of the drag: shifts `deltaDays` and saves. */
  readonly shiftBar: (
    ganttRow: GanttRow,
    mode: DragMode,
    deltaDays: number,
  ) => void
}

/** The new dates of a drag (or of a keyboard shift). */
export function shiftDates(
  mode: DragMode,
  originalStart: Date,
  originalEnd: Date,
  deltaDays: number,
): { start: Date; end: Date } {
  if (mode === 'resize-left') {
    let start = shiftLocalDate(originalStart, { days: deltaDays })
    if (start > originalEnd) start = originalEnd
    return { start, end: originalEnd }
  }
  if (mode === 'resize-right') {
    let end = shiftLocalDate(originalEnd, { days: deltaDays })
    if (end < originalStart) end = originalStart
    return { start: originalStart, end }
  }
  return {
    start: shiftLocalDate(originalStart, { days: deltaDays }),
    end: shiftLocalDate(originalEnd, { days: deltaDays }),
  }
}

/** What the drag saves: dates (string) and the group (list of ids). */
type DragPayload = Record<string, string | Array<string>>

/** Start and end saved in the Gantt date fields. */
function datePayload(fields: FieldMap, start: Date, end: Date): DragPayload {
  const payload: DragPayload = {}
  if (fields.startDate) {
    payload[fields.startDate.slug] = writeFieldDate(
      start,
      fields.startDate.format,
    )
  }
  if (fields.dueDate) {
    payload[fields.dueDate.slug] = writeFieldDate(end, fields.dueDate.format)
  }
  return payload
}

/** The optimistic one: the `rowId` row with the same payload that goes to the API. */
function patchRow(
  rowId: string,
  payload: DragPayload,
): (prev: Array<WorkspaceRowShowResponse>) => Array<WorkspaceRowShowResponse> {
  return (prev) =>
    prev.map((r) => {
      if (r._id !== rowId) return r
      const updated = { ...r }
      for (const [slug, value] of Object.entries(payload)) {
        updated[slug] = value
      }
      return updated
    })
}

/** Follows the mouse on the window during the drag; returns the teardown. */
function listenMouseDrag(
  onMove: (e: MouseEvent) => void,
  onUp: () => void,
): () => void {
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', onUp)
  return (): void => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', onUp)
  }
}

export function useBarDrag({
  dayWidth,
  fields,
  groupYRanges,
  rowPositionMap,
  onCommit,
}: UseBarDragOptions): UseBarDragReturn {
  const [dragState, setDragState] = React.useState<DragState | null>(null)
  const [dragDelta, setDragDelta] = React.useState(0)
  const [dragDeltaY, setDragDeltaY] = React.useState(0)
  const dragDeltaRef = React.useRef(0)
  const dragDeltaYRef = React.useRef(0)

  const handleBarMouseDown = (
    e: React.MouseEvent,
    ganttRow: GanttRow,
    mode: DragMode,
  ): void => {
    if (!ganttRow.start) return
    e.preventDefault()
    e.stopPropagation()
    setDragState({
      rowId: ganttRow.row._id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      originalStart: ganttRow.start,
      originalEnd: ganttRow.end ?? ganttRow.start,
      originalGroupId: ganttRow.status?.id ?? null,
    })
    setDragDelta(0)
    setDragDeltaY(0)
  }

  React.useEffect(() => {
    if (!dragState) return

    const handleMouseMove = (e: MouseEvent): void => {
      const deltaX = e.clientX - dragState.startX
      const deltaY = e.clientY - dragState.startY
      dragDeltaRef.current = deltaX
      dragDeltaYRef.current = deltaY
      setDragDelta(deltaX)
      setDragDeltaY(deltaY)
    }

    const handleMouseUp = (): void => {
      const deltaDays = Math.round(dragDeltaRef.current / dayWidth)
      const deltaY = dragDeltaYRef.current
      const hasDateChange = deltaDays !== 0

      // Detect a vertical group change ('move' mode only)
      let newGroupId: string | null = null
      if (dragState.mode === 'move' && fields.list) {
        const currentPos = rowPositionMap.get(dragState.rowId)
        if (currentPos) {
          const targetY = currentPos.y + deltaY + ROW_HEIGHT / 2
          for (const range of groupYRanges) {
            if (targetY >= range.yStart && targetY < range.yEnd) {
              if (
                range.optionId !== (dragState.originalGroupId ?? NO_GROUP_ID)
              ) {
                newGroupId = range.optionId
              }
              break
            }
          }
        }
      }

      const hasGroupChange = newGroupId !== null

      if (hasDateChange || hasGroupChange) {
        const { start: newStart, end: newEnd } = shiftDates(
          dragState.mode,
          dragState.originalStart,
          dragState.originalEnd,
          deltaDays,
        )

        const updateData = datePayload(fields, newStart, newEnd)
        if (hasGroupChange && fields.list) {
          if (newGroupId === NO_GROUP_ID || newGroupId === null) {
            updateData[fields.list.slug] = []
          } else updateData[fields.list.slug] = [newGroupId]
        }

        void onCommit(
          dragState.rowId,
          updateData,
          patchRow(dragState.rowId, updateData),
        )
      }

      setDragState(null)
      setDragDelta(0)
      setDragDeltaY(0)
      dragDeltaRef.current = 0
      dragDeltaYRef.current = 0
    }

    return listenMouseDrag(handleMouseMove, handleMouseUp)
  }, [dragState, dayWidth, fields, groupYRanges, rowPositionMap, onCommit])

  const shiftBar = (
    ganttRow: GanttRow,
    mode: DragMode,
    deltaDays: number,
  ): void => {
    if (!ganttRow.start) return
    const { start, end } = shiftDates(
      mode,
      ganttRow.start,
      ganttRow.end ?? ganttRow.start,
      deltaDays,
    )
    const updateData = datePayload(fields, start, end)
    const rowId = ganttRow.row._id
    void onCommit(rowId, updateData, patchRow(rowId, updateData))
  }

  return { dragState, dragDelta, dragDeltaY, handleBarMouseDown, shiftBar }
}

type UseCreateDragOptions = {
  readonly dayWidth: number
  readonly viewStart: Date
  readonly fields: FieldMap
  readonly timelineRef: React.RefObject<HTMLDivElement | null>
  readonly onCreate: (payload: RowPayload) => void
}

type UseCreateDragReturn = {
  readonly createDrag: CreateDragState | null
  readonly handleTimelineMouseDown: (
    e: React.MouseEvent<HTMLElement>,
    groupOptionId: string,
  ) => void
}

export function useCreateDrag({
  dayWidth,
  viewStart,
  fields,
  timelineRef,
  onCreate,
}: UseCreateDragOptions): UseCreateDragReturn {
  const [createDrag, setCreateDrag] = React.useState<CreateDragState | null>(
    null,
  )

  const handleTimelineMouseDown = (
    e: React.MouseEvent<HTMLElement>,
    groupOptionId: string,
  ): void => {
    if (targetHTMLElement(e.target)?.closest('[data-gantt-bar]')) return
    if (!fields.startDate || !fields.dueDate) return

    const rowEl = e.currentTarget
    const rect = rowEl.getBoundingClientRect()
    // The row `rect` already moves with the scroll: `clientX - rect.left` is the
    // position in the content. Adding `scrollLeft` counted the scroll twice and
    // the task was born days after the click.
    const x = e.clientX - rect.left

    const rowsContainer = rowEl.closest('[data-gantt-rows]')
    let rowTop = rowEl.offsetTop
    if (rowsContainer) {
      rowTop =
        rowEl.getBoundingClientRect().top -
        rowsContainer.getBoundingClientRect().top
    }

    setCreateDrag({
      groupOptionId,
      startX: x,
      currentX: x,
      timelineLeft: rect.left - (timelineRef.current?.scrollLeft ?? 0),
      rowTop,
      rowHeight: ROW_HEIGHT,
    })
  }

  React.useEffect(() => {
    if (!createDrag) return

    const handleMouseMove = (e: MouseEvent): void => {
      const scrollLeft = timelineRef.current?.scrollLeft ?? 0
      const rect = timelineRef.current?.getBoundingClientRect()
      if (!rect) return
      const x = e.clientX - rect.left + scrollLeft
      setCreateDrag((prev) => {
        if (prev) return { ...prev, currentX: x }
        return null
      })
    }

    const handleMouseUp = (): void => {
      if (!createDrag || !fields.startDate || !fields.dueDate) {
        setCreateDrag(null)
        return
      }

      const minX = Math.min(createDrag.startX, createDrag.currentX)
      const maxX = Math.max(createDrag.startX, createDrag.currentX)

      if (maxX - minX < dayWidth / 2) {
        setCreateDrag(null)
        return
      }

      const startDayIndex = Math.floor(minX / dayWidth)
      const endDayIndex = Math.floor(maxX / dayWidth)

      const payload: RowPayload = datePayload(
        fields,
        shiftLocalDate(viewStart, { days: startDayIndex }),
        shiftLocalDate(viewStart, { days: endDayIndex }),
      )

      if (fields.title) payload[fields.title.slug] = m.views_gantt_new_task()

      if (
        fields.list &&
        createDrag.groupOptionId &&
        createDrag.groupOptionId !== NO_GROUP_ID
      ) {
        payload[fields.list.slug] = [createDrag.groupOptionId]
      }

      onCreate(payload)
      setCreateDrag(null)
    }

    return listenMouseDrag(handleMouseMove, handleMouseUp)
  }, [createDrag, dayWidth, viewStart, fields, timelineRef, onCreate])

  return { createDrag, handleTimelineMouseDown }
}
