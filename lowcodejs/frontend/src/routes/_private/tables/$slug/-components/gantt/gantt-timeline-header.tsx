import React from 'react'

import { cn } from '#/lib/cn'
import { BROWSER_TIME_ZONE, formatInstantIn } from '#/lib/i18n'
import { isLocalToday, isLocalWeekend } from '#/lib/local-calendar'

import type { ZoomLevel } from './gantt-types'

type TimelineMonthHeadersProps = {
  readonly days: ReadonlyArray<Date>
  readonly dayWidth: number
}

export function TimelineMonthHeaders({
  days,
  dayWidth,
}: TimelineMonthHeadersProps): React.JSX.Element {
  const months: Array<{ label: string; width: number }> = []
  let currentLabel = ''
  let currentWidth = 0

  for (const day of days) {
    const label = formatInstantIn(day, 'MMMM yyyy', BROWSER_TIME_ZONE)
    if (label !== currentLabel) {
      if (currentLabel)
        months.push({ label: currentLabel, width: currentWidth })
      currentLabel = label
      currentWidth = dayWidth
    } else {
      currentWidth += dayWidth
    }
  }
  if (currentLabel) months.push({ label: currentLabel, width: currentWidth })

  return (
    <div
      data-slot="timeline-month-headers"
      className="flex"
      style={{ height: 28 }}
    >
      {months.map((m, i) => (
        <div
          key={i}
          className="shrink-0 truncate border-r px-2 text-xs font-medium leading-7 capitalize"
          style={{ width: m.width }}
        >
          {m.label}
        </div>
      ))}
    </div>
  )
}

/**
 * The label of each day column per zoom: on day every one, on week day 1 and
 * multiples of 7, on month only the first day of each month.
 */
const DAY_LABEL_BY_ZOOM: Record<ZoomLevel, (day: Date, i: number) => string> = {
  day: (day) => formatInstantIn(day, 'd', BROWSER_TIME_ZONE),
  week: (day, i) => {
    if (day.getDate() === 1 || i === 0) {
      return formatInstantIn(day, 'd MMM', BROWSER_TIME_ZONE)
    }
    if (day.getDate() % 7 === 0) {
      return formatInstantIn(day, 'd', BROWSER_TIME_ZONE)
    }
    return ''
  },
  month: (day) => {
    if (day.getDate() === 1)
      return formatInstantIn(day, 'MMM yy', BROWSER_TIME_ZONE)
    return ''
  },
}

type GanttTimelineHeaderProps = {
  readonly days: ReadonlyArray<Date>
  readonly dayWidth: number
  readonly zoom: ZoomLevel
  readonly headerHeight: number
}

export function GanttTimelineHeader({
  days,
  dayWidth,
  zoom,
  headerHeight,
}: GanttTimelineHeaderProps): React.JSX.Element {
  let dayRowHeight = 20
  if (zoom === 'month') {
    dayRowHeight = headerHeight
  }

  return (
    <div
      data-slot="gantt-timeline-header"
      data-testid="gantt-timeline-header"
      className="sticky top-0 z-sticky border-b bg-background"
      style={{ height: headerHeight }}
    >
      {zoom !== 'month' && (
        <TimelineMonthHeaders
          days={days}
          dayWidth={dayWidth}
        />
      )}
      <div
        className="flex"
        style={{ height: dayRowHeight }}
      >
        {days.map((day, i) => (
          <div
            key={i}
            className={cn(
              'shrink-0 border-r text-center text-meta leading-5 text-muted-foreground',
              isLocalToday(day) && 'bg-primary/10 font-bold text-primary',
              isLocalWeekend(day) && 'bg-muted/30',
            )}
            style={{ width: dayWidth }}
          >
            {DAY_LABEL_BY_ZOOM[zoom](day, i)}
          </div>
        ))}
      </div>
    </div>
  )
}
