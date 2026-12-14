import { Button } from '#/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader } from '#/components/ui/empty'
import { ScrollArea } from '#/components/ui/scroll-area'
import type { CalendarEventItem } from '#/lib/calendar-helpers'
import { BROWSER_TIME_ZONE, formatInstantIn } from '#/lib/i18n'
import { isSameLocal, startOfLocal } from '#/lib/local-calendar'
import { m } from '#/paraglide/messages.js'

type CalendarAgendaViewProps = {
  readonly events: ReadonlyArray<CalendarEventItem>
  readonly onSelectEvent: (event: CalendarEventItem) => void
}

export function CalendarAgendaView({
  events,
  onSelectEvent,
}: CalendarAgendaViewProps): React.JSX.Element {
  if (events.length === 0) {
    return (
      <Empty
        data-slot="calendar-agenda-view"
        data-testid="calendar-agenda-view"
      >
        <EmptyHeader>
          <EmptyDescription>
            {m.views_calendar_agenda_view_no_appointment_valid_date_show()}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <ScrollArea
      data-slot="calendar-agenda-view"
      data-testid="calendar-agenda-view"
      className="h-full"
    >
      <div className="divide-y">
        {events.map((event, index) => {
          const day = startOfLocal(event.start, 'day')
          // The day header opens each run of events on the same day; read from
          // the previous event, not from a variable the map reassigns.
          const previous = events[index - 1]
          const showHeader =
            !previous ||
            !isSameLocal(startOfLocal(previous.start, 'day'), day, 'day')

          let endDateLabel = formatInstantIn(
            event.end,
            'dd/MM/yyyy HH:mm',
            BROWSER_TIME_ZONE,
          )
          if (isSameLocal(event.start, event.end, 'day')) {
            endDateLabel = formatInstantIn(
              event.end,
              'HH:mm',
              BROWSER_TIME_ZONE,
            )
          }

          return (
            <div key={event.rowId}>
              {showHeader && (
                <div className="sticky top-0 z-sticky border-y bg-background/95 px-4 py-2 text-sm font-medium backdrop-blur supports-[backdrop-filter]:bg-background/70">
                  {formatInstantIn(
                    day,
                    m.views_calendar_agenda_day_pattern(),
                    BROWSER_TIME_ZONE,
                  )}
                </div>
              )}
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-full cursor-pointer justify-start rounded-none px-4 py-3 text-left hover:bg-muted/40"
                onClick={() => onSelectEvent(event)}
              >
                <div className="flex w-full items-start gap-3">
                  <span
                    className="mt-1 size-3 shrink-0 rounded-full"
                    style={{ backgroundColor: event.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{event.title}</div>
                    <div className="mt-0.5 flex flex-col gap-0.5 text-xs text-muted-foreground">
                      <div>
                        <span className="font-medium text-foreground/70">
                          {m.views_calendar_agenda_view_date()}
                        </span>{' '}
                        {formatInstantIn(
                          event.start,
                          'dd/MM/yyyy',
                          BROWSER_TIME_ZONE,
                        )}
                        {', '}
                        {formatInstantIn(
                          event.start,
                          'HH:mm',
                          BROWSER_TIME_ZONE,
                        )}
                        {' - '}
                        {endDateLabel}
                      </div>
                      {event.participants.length > 0 && (
                        <div>
                          <span className="font-medium text-foreground/70">
                            {m.views_calendar_agenda_view_participants()}
                          </span>{' '}
                          {event.participants
                            .map((p) => p.name.trim())
                            .join(', ')}
                        </div>
                      )}
                      {event.description && (
                        <div className="line-clamp-2">
                          <span className="font-medium text-foreground/70">
                            {m.views_calendar_agenda_view_description()}
                          </span>{' '}
                          {event.description}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </Button>
            </div>
          )
        })}
      </div>
    </ScrollArea>
  )
}
