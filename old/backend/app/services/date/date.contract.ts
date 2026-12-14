export type MonthBucket = {
  readonly key: string
  readonly label: string
}

/** The wall-clock parts of a date, as `DateFormat.zonedTimeToUtc` receives them. */
export type ZonedParts = Parameters<typeof DateFormat.zonedTimeToUtc>[0]

/** `createdAt` range ready for the Mongo filter. */
export type CreatedAtRange = Partial<Record<'$gte' | '$lte', Date>>

/**
 * Date and time. Single source; before, the same logic appeared reimplemented in
 * 5 contexts: CSV file name, 4 identical copies of `toISOString()` in the
 * export use-cases, UTC day cut in cascade-dropdown, pt-BR
 * formatting in TaskLogger and the dashboard monthly buckets.
 */
export abstract class DateContract {
  /** Agora. */
  abstract now(): Date

  /** Today at midnight, in the process time zone (script sandbox API). */
  abstract today(): Date

  /** `YYYY-MM-DD` in UTC. */
  abstract isoDate(date: Date): string

  /** Full ISO 8601; empty string when the value is null or invalid. */
  abstract toIso(value: Date | string | null | undefined): string

  /** Start of the day (00:00:00.000) in UTC. */
  abstract startOfDay(value: Date | string): Date

  /** End of the day (23:59:59.999) in UTC. */
  abstract endOfDay(value: Date | string): Date

  /**
   * Formats by mask (`dd`, `MM`, `yyyy`, `HH`, `mm`, `ss`), in the process
   * time zone (script sandbox API).
   */
  abstract format(date: Date, mask?: string): string

  /**
   * Formats by mask in the requested time zone (IANA, e.g. `America/Sao_Paulo`).
   * Without a time zone, the process one. It is what the screen shows: the date in the reader's time zone.
   */
  abstract formatInZone(date: Date, mask?: string, timeZone?: string): string

  /**
   * The instant at which the `timeZone` wall clock shows the given date/time.
   * `20/10/2026` typed in Sao Paulo is `2026-10-20T03:00Z`, and that is what the
   * screen date picker writes; reading it as UTC shifted the day in a negative time zone.
   */
  abstract fromZonedParts(parts: ZonedParts, timeZone?: string): Date

  /** The IANA time zone if the value is a valid time zone; `undefined` otherwise. */
  abstract resolveTimeZone(value: unknown): string | undefined

  /**
   * Today's midnight in the time zone, in UTC. An absent time zone or one `Intl` does not
   * know falls back to the instance one (`APP_TIMEZONE`), instead of bringing down the screen.
   */
  abstract startOfTodayIn(timeZone?: string): Date

  /** The value date (`Date` comes back as it came); `null` if empty or invalid. */
  abstract parse(value: unknown): Date | null

  /**
   * `{ $gte, $lte }` range of `createdAt` from the screen `date-from`/`date-to`.
   * An empty or invalid bound is left out; `null` when none
   * remains.
   */
  abstract createdAtRange(
    from: string | undefined,
    to: string | undefined,
  ): CreatedAtRange | null

  /** Short date and time in pt-BR, in the instance time zone. */
  abstract formatPtBR(date: Date): string

  /**
   * A masked date in the requested time zone, or in the instance one (`APP_TIMEZONE`) without
   * it. Empty for a null or invalid value. It is what the CSV shows: the date the
   * person sees on screen.
   */
  abstract formatLocal(
    value: Date | string | null | undefined,
    mask?: string,
    timeZone?: string,
  ): string

  /** `YYYY-MM` key of the month of a date, in the instance time zone. */
  abstract monthKey(value: Date | string): string

  /** The instant `minutes` minutes ago (code deadline, session). */
  abstract minutesAgo(minutes: number): Date

  /**
   * `value` plus `days` calendar days (negative goes back), in the instance
   * time zone: the daylight saving switch day counts as one day, not
   * as 24h.
   */
  abstract addDays(value: Date, days: number): Date

  /** Minutes elapsed since `value`, with fraction. */
  abstract minutesSince(value: Date): number

  /** The last `count` months (oldest first), with a pt-BR label. */
  abstract lastMonths(count: number): Array<MonthBucket>
}
import type { DateFormat } from '#core/date-format'
