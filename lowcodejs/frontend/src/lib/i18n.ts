import { DateTime } from 'luxon'

import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'

/**
 * Time zone of displayed dates: the backend instance default
 * (`APP_TIMEZONE`). A fixed time zone, not the browser's, so SSR and
 * hydration write the same string (`_standards/frontend.md` §3.5).
 */
const DISPLAY_TIME_ZONE = 'America/Sao_Paulo'

/**
 * The browser time zone, in Luxon spelling. Only the calendar and the Gantt format
 * in it, because both grids are built in local days
 * (`lib/local-calendar.ts`; deviation recorded in `frontend/AGENTS.md`).
 */
export const BROWSER_TIME_ZONE = 'system'

/**
 * The accepted tokens, in Luxon `toFormat` style, plus text in
 * single quotes, which comes out literally
 * (_doc-lib/luxon.md#formatting, https://moment.github.io/luxon/docs/formatting.md).
 */
const PATTERN_TOKEN = /'[^']*'|yyyy|yy|MMMM|MMM|MM|dd|d|EEE|HH|mm|ss/g

/**
 * The instant the API sent (ISO 8601 text) in the requested zone and in the
 * current language (`i18n.md` §2). Without an offset it counts as UTC, the way
 * `Date` read a date without time. An unreadable value or a nonexistent zone
 * gives an invalid `DateTime`, never an error
 * (_doc-lib/luxon.md#validity, https://moment.github.io/luxon/docs/validity.md;
 * _doc-lib/luxon.md#zones, https://moment.github.io/luxon/docs/zones.md).
 */
function isoDateTime(value: string, timeZone: string): DateTime {
  return DateTime.fromISO(value, { zone: 'utc' })
    .setZone(timeZone)
    .setLocale(getLocale())
}

/** A `Date` the screen built (grid day, picked date) in the zone and language. */
function jsDateTime(value: Date, timeZone: string): DateTime {
  return DateTime.fromJSDate(value, { zone: timeZone }).setLocale(getLocale())
}

/** The `DateTime` in a token pattern; an invalid one becomes `-`. */
function formatPattern(date: DateTime, pattern: string): string {
  if (!date.isValid) return '-'
  return pattern.replace(PATTERN_TOKEN, (token) => {
    if (token.startsWith("'")) return token.slice(1, -1)
    return formatToken(date, token)
  })
}

/**
 * A token in the spelling the screen already showed: the month abbreviation without the
 * `Intl` dot (`out.` becomes `out`) and the weekday without `-feira` (`terça`).
 */
function formatToken(date: DateTime, token: string): string {
  if (token === 'MMM') return date.toFormat('MMM').replace(/\.$/, '')
  if (token === 'EEE') return date.toFormat('EEEE').replace(/-feira$/, '')
  return date.toFormat(token)
}

/**
 * The date in a token pattern (`dd/MM/yyyy HH:mm`, text in single quotes
 * is literal), always in an explicit time zone: the display one by default, `UTC` for
 * the calendar day of a date-only field (`lib/date-only.ts`) or the
 * browser's for the calendar and Gantt grid (`BROWSER_TIME_ZONE`).
 *
 * An invalid or missing value becomes `-`.
 */
export function formatDateIn(
  value: string | null | undefined,
  pattern: string,
  timeZone: string = DISPLAY_TIME_ZONE,
): string {
  if (!value) return '-'
  return formatPattern(isoDateTime(value, timeZone), pattern)
}

/**
 * The same pattern for a `Date` the screen built (the calendar and Gantt grid
 * days, the picked date, the export stamp). An invalid `Date` becomes `-`.
 */
export function formatInstantIn(
  value: Date | null | undefined,
  pattern: string,
  timeZone: string = DISPLAY_TIME_ZONE,
): string {
  if (!value) return '-'
  return formatPattern(jsDateTime(value, timeZone), pattern)
}

/** Long date and time (`13 de out de 2026 às 14:03:22`). */
export function formatDate(value: string | null | undefined): string {
  return formatDateIn(value, m.common_date_time_long_pattern())
}

/**
 * The short date of table cells (`dd/MM/yy HH:mm`). The long format did not
 * fit in the column and was cut off by the border without an ellipsis; it still applies
 * in the `title` (`DataTableDate`) and on detail screens.
 */
export function formatDateShort(value: string | null | undefined): string {
  return formatDateIn(value, 'dd/MM/yy HH:mm')
}

/** The day (`dd/mm/aaaa`) in the display time zone. */
export function formatDisplayDay(value: string): string {
  return formatDateIn(value, 'dd/MM/yyyy')
}

/**
 * How long ago, short (`agora`, `há 5min`, `há 3h`, `há 2d`); past one
 * week, the day in the display time zone. An invalid value becomes `-`.
 */
export function formatRelativeTime(
  value: string,
  now: number = Date.now(),
): string {
  const date = isoDateTime(value, DISPLAY_TIME_ZONE)
  if (!date.isValid) return '-'
  const seconds = Math.floor(DateTime.fromMillis(now).diff(date).as('seconds'))
  if (seconds < 60) return m.common_relative_now()
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return m.common_relative_minutes({ minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return m.common_relative_hours({ hours })
  const days = Math.floor(hours / 24)
  if (days < 7) return m.common_relative_days({ days })
  return formatDisplayDay(value)
}

/** A rating average with one decimal place, in the current locale (`4,5`, `4.5`). */
export function formatRating(value: number): string {
  return new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value)
}
