import { formatDateIn } from './i18n'

/**
 * A date field **without time** stores a calendar day, not an instant.
 *
 * The convention, same as the backend's (`backend/app/core/date-format.ts`): the day is
 * stored at UTC noon and the UTC day is read, with no time zone conversion. Midnight in one
 * time zone, read in another, became the previous day: the spreadsheet wizard stored
 * 00:00Z and Brazil saw the day before; a browser in UTC-5 saw the day before the
 * import's 03:00Z. Read by the UTC day, what is already stored (00:00Z, 03:00Z
 * or 12:00Z) shows the right day in any time zone.
 *
 * A field with time is still an instant, displayed in the display time zone
 * (`formatFieldDate`).
 */
export function isDateOnlyFormat(format: string | null | undefined): boolean {
  return !/[Hhms]/.test(format || 'dd/MM/yyyy')
}

/**
 * Whether a `Date` parsed from text (the API value, what the person typed) is a
 * real date: `new Date('garbage')` is an `Invalid Date`, whose time is `NaN`.
 * The one place that asks; a parse that can fail ends here.
 */
export function isValidDate(date: Date): boolean {
  return !Number.isNaN(date.getTime())
}

/** The stored value as a local `Date` for display and for the picker. */
export function readFieldDate(
  value: string,
  format: string | null | undefined,
): Date {
  const date = new Date(value)
  if (!isDateOnlyFormat(format) || !isValidDate(date)) return date
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

/** The `Date` chosen on screen as the value that goes to the API. */
export function writeFieldDate(
  date: Date,
  format: string | null | undefined,
): string {
  if (!isDateOnlyFormat(format)) return date.toISOString()
  return new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12),
  ).toISOString()
}

/**
 * The value of a date field in its mask: calendar day read in UTC
 * (as stored), instant in the display time zone.
 */
export function formatFieldDate(
  value: string,
  format: string | null | undefined,
): string {
  const pattern = format || 'dd/MM/yyyy'
  if (isDateOnlyFormat(pattern)) return formatDateIn(value, pattern, 'UTC')
  return formatDateIn(value, pattern)
}
