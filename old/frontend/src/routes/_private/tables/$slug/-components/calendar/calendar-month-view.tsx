import React from 'react'

import { Button } from '#/components/ui/button'
import { eventOccursOnDay, formatEventTimeRange } from '#/lib/calendar-helpers'
import { BROWSER_TIME_ZONE, formatInstantIn } from '#/lib/i18n'
import {
  eachLocalDay,
  endOfLocal,
  isLocalToday,
  isSameLocal,
  startOfLocal,
} from '#/lib/local-calendar'
import { m } from '#/paraglide/messages.js'

import type { CalendarGridViewProps } from './view-props'

type CalendarMonthViewProps = CalendarGridViewProps

export function CalendarMonthView({
  currentDate,
  events,
  onSelectEvent,
}: CalendarMonthViewProps): React.JSX.Element {
  const gridStart = startOfLocal(startOfLocal(currentDate, 'month'), 'week')
  const gridEnd = endOfLocal(endOfLocal(currentDate, 'month'), 'week')
  const days = eachLocalDay(gridStart, gridEnd)
  // The open day shows every event; the others, only the first three.
  const [expandedDay, setExpandedDay] = React.useState<string | null>(null)

  return (
    <div
      data-slot="calendar-month-view"
      data-testid="calendar-month-view"
      className="flex h-full min-h-0 flex-col"
    >
      <div className="grid grid-cols-7 border-b text-xs font-medium text-muted-foreground">
        {/* The grid goes from Monday to Sunday, so `days` always has at least
            one week: the first 7 are the header. */}
        {days.slice(0, 7).map((day, index) => {
          return (
            <div
              key={index}
              className="border-r px-2 py-2 last:border-r-0"
            >
              {formatInstantIn(day, 'EEE', BROWSER_TIME_ZONE)}
            </div>
          )
        })}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-7 auto-rows-fr">
        {days.map((day) => {
          const dayEvents = events.filter((event) =>
            eventOccursOnDay(event, day),
          )
          const dayKey = day.toISOString()
          const isExpanded = expandedDay === dayKey
          let visibleEvents = dayEvents.slice(0, 3)
          if (isExpanded) visibleEvents = dayEvents
          return (
            <div
              key={day.toISOString()}
              data-outside={
                !isSameLocal(day, currentDate, 'month') || undefined
              }
              data-today={isLocalToday(day) || undefined}
              className="group/day min-h-16 border-r border-b p-1 align-top data-outside:bg-muted/20 sm:min-h-28"
            >
              <div className="mb-1 flex items-center justify-between px-1">
                <span className="inline-flex size-6 items-center justify-center rounded-full text-xs group-data-outside/day:text-muted-foreground group-data-today/day:bg-primary group-data-today/day:text-primary-foreground">
                  {formatInstantIn(day, 'd', BROWSER_TIME_ZONE)}
                </span>
                {dayEvents.length > 0 && (
                  <span className="text-meta text-muted-foreground">
                    {dayEvents.length}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1">
                {visibleEvents.map((event) => {
                  const startsToday = isSameLocal(event.start, day, 'day')
                  let timeLabel: string = m.views_calendar_month_continues()
                  if (startsToday) {
                    timeLabel = formatEventTimeRange(event)
                  }
                  return (
                    <Button
                      key={`${event.rowId}-${day.toISOString()}`}
                      type="button"
                      variant="ghost"
                      className="h-auto w-full cursor-pointer justify-start rounded-sm px-1.5 py-1 text-left hover:bg-muted/40"
                      onClick={() => onSelectEvent(event)}
                    >
                      <div className="flex min-w-0 items-start gap-1.5">
                        <span
                          className="mt-1 size-2 rounded-full"
                          style={{ backgroundColor: event.color }}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium leading-4">
                            {event.title}
                          </div>
                          <div className="truncate text-meta text-muted-foreground">
                            {timeLabel}
                          </div>
                        </div>
                      </div>
                    </Button>
                  )
                })}

                {dayEvents.length > 3 && (
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto px-1.5 py-0 text-meta text-muted-foreground"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      let next: string | null = dayKey
                      if (isExpanded) next = null
                      setExpandedDay(next)
                    }}
                  >
                    {isExpanded && m.views_calendar_month_view_show_less()}
                    {!isExpanded &&
                      m.views_calendar_month_view_more({
                        value: dayEvents.length - 3,
                      })}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
