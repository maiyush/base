import { Service } from 'fastify-decorators'
import { DateTime } from 'luxon'

import { DateFormat } from '#core/date-format'
import { Env } from '#start/env'

import type { CreatedAtRange, MonthBucket, ZonedParts } from './date.contract'
import { DateContract } from './date.contract'

const MONTH_LABELS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const

const DEFAULT_MASK = 'dd/MM/yyyy'

/**
 * Date and time over Luxon (`tooling.md` §0.1). Text without an offset is read in
 * UTC, never in the machine time zone (`_doc-lib/luxon.md#parsing`); what the person
 * reads on screen (dashboard month, short date) comes out in the instance time zone
 * (`APP_TIMEZONE`) when the call does not bring another. `today` and `format` stay
 * in the process time zone, stated explicitly, because they are a script API.
 */
@Service()
export default class DateService implements DateContract {
  /** `Date` as it came; text through `DateFormat.readDateText`. */
  private toDateTime(value: Date | string): DateTime {
    if (value instanceof Date) return DateTime.fromJSDate(value)
    return DateFormat.readDateText(value)
  }

  now(): Date {
    return DateTime.now().toJSDate()
  }

  today(): Date {
    // The process zone, on purpose: `today()` and `format()` are the script
    // sandbox API (`utils.today`, `utils.formatDate`), and scripts already
    // running in client installations read their output.
    return DateTime.now().setZone('system').startOf('day').toJSDate()
  }

  isoDate(date: Date): string {
    return DateTime.fromJSDate(date, { zone: 'utc' }).toISODate() ?? ''
  }

  toIso(value: Date | string | null | undefined): string {
    if (!value) return ''
    return this.toDateTime(value).toUTC().toISO() ?? ''
  }

  startOfDay(value: Date | string): Date {
    return this.toDateTime(value).toUTC().startOf('day').toJSDate()
  }

  endOfDay(value: Date | string): Date {
    return this.toDateTime(value).toUTC().endOf('day').toJSDate()
  }

  format(date: Date, mask: string = DEFAULT_MASK): string {
    return this.formatInZone(date, mask, 'system')
  }

  formatInZone(
    date: Date,
    mask: string = DEFAULT_MASK,
    timeZone?: string,
  ): string {
    if (!(date instanceof Date)) return ''
    return DateFormat.formatInTimeZone(date, mask, timeZone)
  }

  fromZonedParts(parts: ZonedParts, timeZone?: string): Date {
    return DateFormat.zonedTimeToUtc(parts, timeZone)
  }

  resolveTimeZone(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined
    const timeZone = value.trim()
    if (timeZone === '' || !DateFormat.isValidTimeZone(timeZone))
      return undefined
    return timeZone
  }

  startOfTodayIn(timeZone?: string): Date {
    let zone = Env.APP_TIMEZONE
    if (timeZone && DateFormat.isValidTimeZone(timeZone)) zone = timeZone
    return DateTime.now().setZone(zone).startOf('day').toJSDate()
  }

  parse(value: unknown): Date | null {
    if (value instanceof Date) return value
    if (typeof value !== 'string' && typeof value !== 'number') return null
    if (!value) return null
    const parsed = this.toDateTime(String(value))
    if (!parsed.isValid) return null
    return parsed.toJSDate()
  }

  createdAtRange(
    from: string | undefined,
    to: string | undefined,
  ): CreatedAtRange | null {
    const range: CreatedAtRange = {}
    const start = this.parse(from)
    const end = this.parse(to)
    if (start) range.$gte = start
    if (end) range.$lte = end
    if (Object.keys(range).length === 0) return null
    return range
  }

  formatLocal(
    value: Date | string | null | undefined,
    mask: string = 'dd/MM/yyyy HH:mm:ss',
    timeZone: string = Env.APP_TIMEZONE,
  ): string {
    if (!value) return ''
    const parsed = this.toDateTime(value)
    if (!parsed.isValid) return ''
    return DateFormat.formatInTimeZone(parsed.toJSDate(), mask, timeZone)
  }

  formatPtBR(date: Date): string {
    return DateFormat.formatShortPtBR(date, Env.APP_TIMEZONE)
  }

  monthKey(value: Date | string): string {
    return this.toDateTime(value).setZone(Env.APP_TIMEZONE).toFormat('yyyy-MM')
  }

  minutesAgo(minutes: number): Date {
    return DateTime.now().minus({ minutes }).toJSDate()
  }

  addDays(value: Date, days: number): Date {
    return DateTime.fromJSDate(value, { zone: Env.APP_TIMEZONE })
      .plus({ days })
      .toJSDate()
  }

  minutesSince(value: Date): number {
    return DateTime.now().diff(DateTime.fromJSDate(value), 'minutes').minutes
  }

  lastMonths(count: number): Array<MonthBucket> {
    const current = DateTime.now().setZone(Env.APP_TIMEZONE).startOf('month')
    const buckets: Array<MonthBucket> = []

    for (let offset = count - 1; offset >= 0; offset -= 1) {
      const ref = current.minus({ months: offset })
      buckets.push({
        key: ref.toFormat('yyyy-MM'),
        // `month` goes from 1 to 12: the label always exists.
        label: MONTH_LABELS_PT[ref.month - 1] ?? '',
      })
    }

    return buckets
  }
}
