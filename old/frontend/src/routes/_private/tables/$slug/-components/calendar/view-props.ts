import type { CalendarEventItem } from '#/lib/calendar-helpers'

/**
 * The props of a calendar grid. Month and week draw different periods
 * from the same input, and declared the shape twice.
 */
export type CalendarGridViewProps = {
  readonly currentDate: Date
  readonly events: Array<CalendarEventItem>
  readonly onSelectEvent: (event: CalendarEventItem) => void
}
