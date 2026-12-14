import React from 'react'
import { toast } from 'sonner'

import { useOpenOnRequest } from '#/hooks/use-open-on-request'
import { useTablePermission } from '#/hooks/use-table-permission'
import {
  useTableRowCreateMutation,
  useTableRowUpdateMutation,
} from '#/integrations/tanstack-query/mutations/row'
import { replaceById } from '#/lib/by-id'
import { createDialogHandle } from '#/lib/dialog-handle'
import { FIELD_TYPE } from '#/lib/entity'
import {
  getMembersFromRow,
  getProgressValue,
  getTitleValue,
  resolveKanbanFieldMap,
} from '#/lib/kanban-helpers'
import type { FieldMap } from '#/lib/kanban-helpers'
import {
  eachLocalDay,
  isLocalWeekend,
  localDaysBetween,
  shiftLocalDate,
  startOfLocal,
} from '#/lib/local-calendar'
import { populatedRef } from '#/lib/populated-ref'
import { readIds } from '#/lib/row-read'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorUserShowResponse,
  RowPayload,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { useRowListCache } from '../../-use-row-list-cache'
import {
  DAY_WIDTH,
  GanttBar,
  GanttLeftPanel,
  GanttTimelineHeader,
  GanttToolbar,
  NO_GROUP_ID,
  ROW_HEIGHT,
  getBarStyle,
  getStatusLabel,
  parseDate,
  shiftDates,
  useBarDrag,
  useCreateDrag,
} from '../gantt'
import type {
  BarStyle,
  GanttGroup,
  GanttRow,
  RowPosition,
  ZoomLevel,
} from '../gantt'
import { KanbanRowDialog } from '../kanban'
import type { StatefulTableViewProps } from './view-props'

const NAV_STEP_DAYS: Record<ZoomLevel, number> = {
  day: 7,
  week: 30,
  month: 90,
}

/** How many days the timeline shows from the start, per zoom. */
const VIEW_SPAN_DAYS: Record<ZoomLevel, number> = {
  day: 30,
  week: 90,
  month: 365,
}

/** The timeline header: the month zoom has a single row. */
const HEADER_HEIGHT_BY_ZOOM: Record<ZoomLevel, number> = {
  day: 48,
  week: 48,
  month: 28,
}

/** Minimum height of the bars area, so the today marker shows when empty. */
const MIN_CONTENT_HEIGHT = 200

export function TableGanttView({
  data,
  headers,
  tableSlug,
  table,
  listParams,
}: StatefulTableViewProps): React.JSX.Element {
  const rowList = useRowListCache(tableSlug, listParams)
  // Dragging to create and dragging the bar save: they follow the table
  // permission, as on the Kanban and the list. Without this the Gantt offered the gesture to
  // whoever the API rejects, and the bar came back with an error toast (F9-07).
  const permission = useTablePermission(table)
  const canCreateRow = permission.can('CREATE_ROW')
  const canUpdateRow = permission.can('UPDATE_ROW')
  const [activeRow, setActiveRow] =
    React.useState<WorkspaceRowShowResponse | null>(null)
  const [rowNonce, setRowNonce] = React.useState(0)
  const [rowHandle] = React.useState(createDialogHandle)
  const [zoom, setZoom] = React.useState<ZoomLevel>('week')
  const [viewStart, setViewStart] = React.useState<Date>(() =>
    startOfLocal(new Date(), 'month'),
  )
  const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(
    () => new Set(),
  )
  const [filterStatus, setFilterStatus] = React.useState<string | null>(null)
  const [filterMember, setFilterMember] = React.useState<string | null>(null)

  const timelineRef = React.useRef<HTMLDivElement>(null)
  const labelRef = React.useRef<HTMLDivElement>(null)

  useOpenOnRequest({ nonce: rowNonce }, rowHandle)

  const openRow = (row: WorkspaceRowShowResponse): void => {
    setActiveRow(row)
    setRowNonce((value) => value + 1)
  }

  const replaceRow = (updatedRow: WorkspaceRowShowResponse): Promise<void> =>
    rowList.setRows((prev) => replaceById(prev, updatedRow))

  const updateRow = useTableRowUpdateMutation({
    onSuccess: replaceRow,
    onError() {
      toast.error(m.views_table_gantt_view_error_updating_task())
    },
  })

  const createRow = useTableRowCreateMutation({
    async onSuccess(newRow) {
      await rowList.setRows((prev) => [newRow, ...prev])
      openRow(newRow)
      toast.success(m.views_table_gantt_view_task_created())
    },
    onError() {
      toast.error(m.views_table_gantt_view_error_creating_task())
    },
  })

  const fields: FieldMap = resolveKanbanFieldMap(headers)

  // Dependency field (RELATIONSHIP pointing to the same table)

  const dependencyField = headers.find(
    (f) =>
      !f.trashed &&
      f.type === FIELD_TYPE.RELATIONSHIP &&
      f.relationship?.table?.slug === tableSlug,
  )

  // Memoized like on the kanban: without `dropdown` the `?? []` created a new array on
  // every render and recomputed the rows and groups `useMemo`s that read it.
  const listOptions = fields.list?.dropdown ?? []

  // Unique members, for the filter.
  const memberMap = new Map<string, AdministratorUserShowResponse>()
  for (const row of data) {
    const members = getMembersFromRow(row, fields.members)
    for (const member of members) {
      const user = populatedRef(member)
      if (user) memberMap.set(user._id, user)
    }
  }
  const allMembers = Array.from(memberMap.values())

  const ganttRows: Array<GanttRow> = data.map((row) => {
    let dependencyIds: Array<string> = []
    if (dependencyField) dependencyIds = readIds(row[dependencyField.slug])

    let end: Date | null = null
    if (fields.dueDate) {
      end = parseDate(row[fields.dueDate.slug], fields.dueDate.format)
    }
    let start: Date | null = null
    if (fields.startDate) {
      start = parseDate(row[fields.startDate.slug], fields.startDate.format)
    }
    const status = getStatusLabel(row, fields.list)
    const lastOptionId = listOptions[listOptions.length - 1]?.id
    const isOverdue =
      end !== null &&
      end < startOfLocal(new Date(), 'day') &&
      status?.id !== lastOptionId

    return {
      row,
      title: getTitleValue(row, fields.title),
      start,
      end,
      status,
      members: getMembersFromRow(row, fields.members),
      progress: getProgressValue(row, fields.progress),
      dependencyIds,
      isOverdue,
    }
  })

  let filteredRows = ganttRows
  if (filterStatus) {
    filteredRows = filteredRows.filter((r) => r.status?.id === filterStatus)
  }
  if (filterMember) {
    filteredRows = filteredRows.filter((r) =>
      r.members.some((member) => populatedRef(member)?._id === filterMember),
    )
  }

  const groupedRows: Array<GanttGroup> = []
  for (const option of listOptions) {
    groupedRows.push({
      option,
      rows: filteredRows.filter((r) => r.status?.id === option.id),
    })
  }
  const unassigned = filteredRows.filter((r) => !r.status)
  if (unassigned.length > 0) {
    groupedRows.push({
      option: {
        id: NO_GROUP_ID,
        label: m.views_no_list(),
        color: 'var(--muted-foreground)',
      },
      rows: unassigned,
    })
  }

  const viewEnd = shiftLocalDate(viewStart, { days: VIEW_SPAN_DAYS[zoom] })

  const days = eachLocalDay(viewStart, shiftLocalDate(viewEnd, { days: -1 }))

  const dayWidth = DAY_WIDTH[zoom]
  const totalWidth = days.length * dayWidth
  const headerHeight = HEADER_HEIGHT_BY_ZOOM[zoom]

  const computeBarStyle = (
    start: Date | null,
    end: Date | null,
  ): BarStyle | null =>
    getBarStyle(start, end, viewStart, dayWidth, days.length)

  function computeTodayOffset(): number | null {
    const diff = localDaysBetween(viewStart, startOfLocal(new Date(), 'day'))
    if (diff < 0 || diff >= days.length) return null
    return diff * dayWidth + dayWidth / 2
  }
  const todayOffset = computeTodayOffset()

  // The labels panel follows the timeline vertical scroll.
  const handleTimelineScroll = (): void => {
    if (timelineRef.current && labelRef.current) {
      labelRef.current.scrollTop = timelineRef.current.scrollTop
    }
  }

  const handlePrev = (): void =>
    setViewStart((d) => shiftLocalDate(d, { days: -NAV_STEP_DAYS[zoom] }))
  const handleNext = (): void =>
    setViewStart((d) => shiftLocalDate(d, { days: NAV_STEP_DAYS[zoom] }))
  const handleToday = (): void =>
    setViewStart(startOfLocal(new Date(), 'month'))

  const toggleGroup = (groupId: string): void => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  // Y position of each row: the dependency arrows and the vertical drag.
  const rowPositionMap = new Map<string, RowPosition>()
  let yOffset = 0
  for (const group of groupedRows) {
    yOffset += ROW_HEIGHT
    if (collapsedGroups.has(group.option.id)) continue
    for (const ganttRow of group.rows) {
      rowPositionMap.set(ganttRow.row._id, {
        y: yOffset,
        bar: computeBarStyle(ganttRow.start, ganttRow.end),
      })
      yOffset += ROW_HEIGHT
    }
  }

  const total = groupedRows.reduce((acc, g) => {
    if (collapsedGroups.has(g.option.id)) return acc + ROW_HEIGHT
    return acc + ROW_HEIGHT + g.rows.length * ROW_HEIGHT
  }, 0)
  const contentHeight = total || MIN_CONTENT_HEIGHT

  // Map of the groups Y ranges (to detect a drag between groups)
  const groupYRanges: Array<{
    optionId: string
    yStart: number
    yEnd: number
  }> = []
  let y = 0
  for (const group of groupedRows) {
    const groupStart = y
    y += ROW_HEIGHT
    if (!collapsedGroups.has(group.option.id)) {
      y += group.rows.length * ROW_HEIGHT
    }
    groupYRanges.push({
      optionId: group.option.id,
      yStart: groupStart,
      yEnd: y,
    })
  }

  const handleBarDragCommit = async (
    rowId: string,
    updateData: RowPayload,
    optimistic: (
      prev: Array<WorkspaceRowShowResponse>,
    ) => Array<WorkspaceRowShowResponse>,
  ): Promise<void> => {
    // The bar moves before the PUT; if it fails, it goes back (VIEW-GANTT-01a),
    // as on the Kanban. Without this the error toast went out with the bar out of place.
    // Query optimistic recipe on the listing cache: cancel, keep,
    // write and return the snapshot on error. The patch comes from the drag
    // (`optimistic`), not from the `variables`, which is why it stays outside
    // `onMutate`.
    const snapshot = await rowList.applyOptimistic(optimistic)
    updateRow.mutate(
      { slug: tableSlug, rowId, data: updateData },
      {
        onError: () => {
          rowList.restore(snapshot)
        },
      },
    )
  }

  const { dragState, dragDelta, dragDeltaY, handleBarMouseDown, shiftBar } =
    useBarDrag({
      dayWidth,
      fields,
      groupYRanges,
      rowPositionMap,
      onCommit: handleBarDragCommit,
    })

  const handleCreateDragCommit = (payload: RowPayload): void => {
    createRow.mutate({ slug: tableSlug, data: payload })
  }

  const { createDrag, handleTimelineMouseDown } = useCreateDrag({
    dayWidth,
    viewStart,
    fields,
    timelineRef,
    onCreate: handleCreateDragCommit,
  })

  // The bar mid-drag, at the dates it would save on release.
  const getDraggedBarStyle = (ganttRow: GanttRow): BarStyle | null => {
    if (!dragState || dragState.rowId !== ganttRow.row._id) return null
    if (!ganttRow.start) return null

    const { start, end } = shiftDates(
      dragState.mode,
      dragState.originalStart,
      dragState.originalEnd,
      Math.round(dragDelta / dayWidth),
    )
    return computeBarStyle(start, end)
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      data-testid="table-gantt-view"
    >
      <GanttToolbar
        zoom={zoom}
        onZoomChange={setZoom}
        onPrev={handlePrev}
        onNext={handleNext}
        onToday={handleToday}
        filterStatus={filterStatus}
        onFilterStatusChange={setFilterStatus}
        filterMember={filterMember}
        onFilterMemberChange={setFilterMember}
        listOptions={listOptions}
        allMembers={allMembers}
      />

      <div className="flex min-h-0 flex-1">
        <div
          ref={labelRef}
          className="overflow-hidden"
        >
          <GanttLeftPanel
            groupedRows={groupedRows}
            collapsedGroups={collapsedGroups}
            onToggleGroup={toggleGroup}
            onRowClick={openRow}
            headerHeight={headerHeight}
          />
        </div>

        <div
          ref={timelineRef}
          className="min-w-0 flex-1 overflow-auto"
          onScroll={handleTimelineScroll}
        >
          <div style={{ width: totalWidth, minWidth: '100%' }}>
            <GanttTimelineHeader
              days={days}
              dayWidth={dayWidth}
              zoom={zoom}
              headerHeight={headerHeight}
            />

            <div
              className="relative"
              data-gantt-rows
            >
              {todayOffset !== null && (
                <div
                  className="absolute top-0 z-raised w-px bg-destructive"
                  style={{
                    left: todayOffset,
                    height: contentHeight,
                  }}
                />
              )}

              {days.map((day, i) => {
                if (!isLocalWeekend(day)) return null
                return (
                  <div
                    key={i}
                    className="absolute top-0 bg-muted/20"
                    style={{
                      left: i * dayWidth,
                      width: dayWidth,
                      height: contentHeight,
                    }}
                  />
                )
              })}

              {/* Dependency arrows. */}
              <svg
                className="pointer-events-none absolute inset-0 z-cover"
                width={totalWidth}
                height={contentHeight}
              >
                <defs>
                  <marker
                    id="gantt-arrowhead"
                    markerWidth="8"
                    markerHeight="6"
                    refX="8"
                    refY="3"
                    orient="auto"
                  >
                    <polygon
                      points="0 0, 8 3, 0 6"
                      className="fill-muted-foreground/60"
                    />
                  </marker>
                </defs>
                {filteredRows.map((ganttRow) => {
                  if (ganttRow.dependencyIds.length === 0) return null
                  const target = rowPositionMap.get(ganttRow.row._id)
                  if (!target || !target.bar) return null
                  const targetBar = target.bar

                  return ganttRow.dependencyIds.map((depId) => {
                    const source = rowPositionMap.get(depId)
                    if (!source || !source.bar) return null

                    const x1 = source.bar.left + source.bar.width
                    const y1 = source.y + ROW_HEIGHT / 2
                    const x2 = targetBar.left
                    const y2 = target.y + ROW_HEIGHT / 2
                    const midX = x1 + (x2 - x1) / 2

                    return (
                      <path
                        key={`${depId}-${ganttRow.row._id}`}
                        d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        className="stroke-muted-foreground/40"
                        strokeWidth={1.5}
                        markerEnd="url(#gantt-arrowhead)"
                      />
                    )
                  })
                })}
              </svg>

              {createDrag && (
                <div
                  className="absolute z-lifted rounded-sm border-2 border-dashed border-primary/50 bg-primary/10"
                  style={{
                    left: Math.min(createDrag.startX, createDrag.currentX),
                    width: Math.abs(createDrag.currentX - createDrag.startX),
                    top: createDrag.rowTop,
                    height: createDrag.rowHeight,
                    pointerEvents: 'none',
                  }}
                />
              )}

              {groupedRows.map((group) => {
                const isCollapsed = collapsedGroups.has(group.option.id)
                return (
                  <div key={group.option.id}>
                    <div
                      className="border-b bg-muted/40"
                      style={{ height: ROW_HEIGHT }}
                    />

                    {!isCollapsed &&
                      group.rows.map((ganttRow) => {
                        const isDragging = dragState?.rowId === ganttRow.row._id
                        let bar = computeBarStyle(ganttRow.start, ganttRow.end)
                        let dragOffsetY = 0
                        if (isDragging) {
                          bar = getDraggedBarStyle(ganttRow)
                          dragOffsetY = dragDeltaY
                        }
                        const barColor =
                          ganttRow.status?.color ?? 'var(--muted-foreground)'
                        let cursor: string | undefined
                        if (createDrag && !isDragging) cursor = 'crosshair'

                        return (
                          <div
                            role="presentation"
                            key={ganttRow.row._id}
                            className="relative border-b"
                            style={{
                              height: ROW_HEIGHT,
                              cursor,
                            }}
                            onMouseDown={(e) => {
                              if (!canCreateRow) return
                              handleTimelineMouseDown(e, group.option.id)
                            }}
                          >
                            {bar && (
                              <GanttBar
                                ganttRow={ganttRow}
                                bar={bar}
                                barColor={barColor}
                                dayWidth={dayWidth}
                                rowHeight={ROW_HEIGHT}
                                isDragging={isDragging}
                                dragOffsetY={dragOffsetY}
                                onBarMouseDown={(e, row, mode) => {
                                  if (!canUpdateRow) return
                                  handleBarMouseDown(e, row, mode)
                                }}
                                onBarClick={() => openRow(ganttRow.row)}
                                onBarShift={(mode, deltaDays) => {
                                  if (!canUpdateRow) return
                                  shiftBar(ganttRow, mode, deltaDays)
                                }}
                              />
                            )}
                            {!bar && (
                              <div className="flex h-full items-center px-2">
                                <span className="text-meta text-muted-foreground italic">
                                  {m.views_table_gantt_view_no_dates()}
                                </span>
                              </div>
                            )}
                          </div>
                        )
                      })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* The edit dialog is the Kanban one. */}
      <KanbanRowDialog
        handle={rowHandle}
        row={activeRow}
        onRowUpdated={(updatedRow) => {
          void replaceRow(updatedRow)
          setActiveRow(updatedRow)
        }}
        onRowDuplicated={(newRow) => {
          void rowList.setRows((prev) => [newRow, ...prev])
        }}
        onRowDeleted={(rowId) => {
          void rowList.setRows((prev) => prev.filter((r) => r._id !== rowId))
          setActiveRow(null)
        }}
        tableSlug={tableSlug}
        table={table}
        fields={fields}
      />
    </div>
  )
}
