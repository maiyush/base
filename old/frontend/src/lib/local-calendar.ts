import { DateTime } from 'luxon'
import type { DurationLikeObject } from 'luxon'

import { BROWSER_TIME_ZONE } from './i18n'

/**
 * Day math on the calendar and Gantt grid, in the browser time zone (deviation
 * recorded in `frontend/AGENTS.md`): the cell is the viewer's local day, and
 * the event lands on it by the same clock. Outside these grids, displayed dates use
 * the fixed time zone of `lib/i18n.ts`.
 *
 * The math is calendar math in Luxon, not milliseconds: adding a day goes through
 * daylight saving time without touching the wall clock, and a 23h or 25h day counts
 * as one (_doc-lib/luxon.md#math, https://moment.github.io/luxon/docs/math.md).
 * `Date` goes in and out, which is what the grid and the picker carry.
 */
type LocalUnit = 'day' | 'week' | 'month'

function inBrowserZone(date: Date): DateTime {
  return DateTime.fromJSDate(date, { zone: BROWSER_TIME_ZONE })
}

/** `date` plus `duration` (`{ days: 1 }`, `{ months: -1 }`). */
export function shiftLocalDate(date: Date, duration: DurationLikeObject): Date {
  return inBrowserZone(date).plus(duration).toJSDate()
}

/** Start of the local day, ISO week (Monday) or month. */
export function startOfLocal(date: Date, unit: LocalUnit): Date {
  return inBrowserZone(date).startOf(unit).toJSDate()
}

/** Last millisecond of the local day, ISO week (Sunday) or month. */
export function endOfLocal(date: Date, unit: LocalUnit): Date {
  return inBrowserZone(date).endOf(unit).toJSDate()
}

/** Same local day, ISO week or month. */
export function isSameLocal(a: Date, b: Date, unit: LocalUnit): boolean {
  return inBrowserZone(a).hasSame(inBrowserZone(b), unit)
}

export function isLocalToday(date: Date): boolean {
  return isSameLocal(date, new Date(), 'day')
}

/** Saturday or Sunday (in Luxon, 6 and 7). */
export function isLocalWeekend(date: Date): boolean {
  return inBrowserZone(date).weekday >= 6
}

/** Whole days from `from` to `to` (negative if `to` comes first). */
export function localDaysBetween(from: Date, to: Date): number {
  return Math.trunc(inBrowserZone(to).diff(inBrowserZone(from), 'days').days)
}

/** Each local day from `start` to `end`, inclusive, at midnight. */
export function eachLocalDay(start: Date, end: Date): Array<Date> {
  const last = inBrowserZone(end)
  const days: Array<Date> = []
  let day = inBrowserZone(start).startOf('day')
  while (day <= last) {
    days.push(day.toJSDate())
    day = day.plus({ days: 1 })
  }
  return days
}

/** The `<input type="week">` value (`2026-W42`), by the ISO week year. */
export function localISOWeek(date: Date): string {
  return inBrowserZone(date).toFormat("kkkk-'W'WW")
}

/** The local day in ISO (`2026-10-05`); an invalid date becomes `''`. */
export function toLocalISODay(date: Date): string {
  return inBrowserZone(date).toISODate() ?? ''
}

/**
 * ISO without offset (`2026-10-05`, `2026-10-05T14:30`) read as local time, the
 * value of `<input type="datetime-local">` and of the filter URL. Invalid becomes
 * `null` (_doc-lib/luxon.md#parsing, https://moment.github.io/luxon/docs/parsing.md).
 */
export function parseLocalISO(value: string): Date | null {
  const parsed = DateTime.fromISO(value.trim(), { zone: BROWSER_TIME_ZONE })
  if (!parsed.isValid) return null
  return parsed.toJSDate()
}
