import { DateTime, IANAZone } from 'luxon'

/**
 * Dates in the right time zone, with Luxon (_doc-lib/luxon.md): mask, short pt-BR
 * text, midnight of a zone in UTC, calendar day and text parsing.
 * Cross-cutting backend mechanism: services, features and the migration log
 * read from here without instantiating `DateService`.
 */
export class DateFormat {
  private static readonly MASK_TOKENS = [
    'dd',
    'MM',
    'yyyy',
    'HH',
    'mm',
    'ss',
  ] as const

  /**
   * Date written with a mask (`dd/MM/yyyy HH:mm:ss`) in a zone.
   *
   * `DateService.format` read the parts in the process zone, which in the container
   * is UTC: a date stored as Brasilia midnight (03:00Z) came out right, but the
   * hour came out wrong, and a date stored near UTC midnight turned into the next
   * day. Here the zone is explicit. Only the mask tokens change; the rest of the
   * text comes out as it came in.
   */
  static formatInTimeZone(date: Date, mask: string, timeZone?: string): string {
    const dateTime = DateTime.fromJSDate(date, { zone: timeZone })
    if (!dateTime.isValid) return ''

    // Token by token, not `toFormat(mask)`: a script mask such as
    // `dd/MM/yyyy as HH:mm` keeps its literal letters (Luxon reads `s` as seconds).
    return DateFormat.MASK_TOKENS.reduce(
      (output, token) => output.replace(token, dateTime.toFormat(token)),
      mask,
    )
  }

  /**
   * Short date and time in pt-BR (`19/10/2026, 07:30`) in the given zone. It is
   * `DateService.formatPtBR`, and the migration and seed log, which runs outside
   * the container, reads from here without instantiating the service.
   */
  static formatShortPtBR(date: Date, timeZone: string): string {
    return DateTime.fromJSDate(date, { zone: timeZone })
      .setLocale('pt-BR')
      .toLocaleString({ dateStyle: 'short', timeStyle: 'short' })
  }

  /**
   * Instant of the midnight of `year-month-day` in the zone, in UTC. It is what the
   * browser stores when the person picks only the date in the form; the CSV
   * import must store the same, and not UTC midnight (which in Brazil is the
   * previous day at 21h). A non-existent hour at the daylight saving switch moves
   * forward (Luxon, `zones`).
   */
  static zonedTimeToUtc(
    parts: {
      year: number
      month: number
      day: number
      hour?: number
      minute?: number
      second?: number
    },
    timeZone?: string,
  ): Date {
    return DateTime.fromObject(parts, { zone: timeZone }).toJSDate()
  }

  /**
   * Date-only mask (`dd/MM/yyyy`, no time). Such a field holds a calendar day,
   * not an instant: it is stored at UTC noon and read by the UTC day, with no
   * zone conversion. Midnight of one zone, read in another, became the previous
   * day (the wizard stored 00:00Z and Brazil saw the day before; a browser in
   * UTC-5 saw the day before the import's 03:00Z).
   */
  static isDateOnlyMask(mask: string | null | undefined): boolean {
    return !/[Hhms]/.test(mask ?? 'dd/MM/yyyy')
  }

  /** The calendar day as an instant: UTC noon, far from both day switches. */
  static calendarDayToUtc(parts: {
    year: number
    month: number
    day: number
  }): Date {
    return DateTime.utc(parts.year, parts.month, parts.day, 12).toJSDate()
  }

  /**
   * Text as an instant: ISO 8601, RFC 2822, HTTP or SQL, in that order, and with no
   * offset in UTC, never in the machine zone (`_doc-lib/luxon.md#parsing`).
   * Invalid when nothing matches.
   */
  static readDateText(text: string): DateTime {
    const options = { zone: 'utc' }
    const readers: Array<(value: string) => DateTime> = [
      (value: string): DateTime => DateTime.fromISO(value, options),
      (value: string): DateTime => DateTime.fromRFC2822(value, options),
      (value: string): DateTime => DateTime.fromHTTP(value, options),
      (value: string): DateTime => DateTime.fromSQL(value, options),
      // Last resort, kept so installations already importing free-form text
      // (`2026/10/05`, `Oct 5, 2026`) keep reading it: the engine's own reader,
      // the only raw `Date` left, confined here.
      (value: string): DateTime =>
        DateTime.fromJSDate(new Date(value), { zone: 'utc' }),
    ]
    for (const read of readers) {
      const parsed = read(text)
      if (parsed.isValid) return parsed
    }
    return DateTime.invalid('unparsable')
  }

  /** IANA zone that this process's `Intl` knows. */
  static isValidTimeZone(timeZone: string): boolean {
    return IANAZone.isValidZone(timeZone)
  }
}
