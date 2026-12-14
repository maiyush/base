import { DateTime } from 'luxon'

import { isValidDate } from '#/lib/date-only'
import { BROWSER_TIME_ZONE, formatInstantIn } from '#/lib/i18n'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'

/** The short name of each day and month, read in the current language (`i18n.md` §2). */
export const WEEKDAYS: ReadonlyArray<() => string> = [
  m.kit_datepicker_weekday_sun,
  m.kit_datepicker_weekday_mon,
  m.kit_datepicker_weekday_tue,
  m.kit_datepicker_weekday_wed,
  m.kit_datepicker_weekday_thu,
  m.kit_datepicker_weekday_fri,
  m.kit_datepicker_weekday_sat,
]

export const MONTHS_SHORT: ReadonlyArray<() => string> = [
  m.kit_datepicker_month_jan,
  m.kit_datepicker_month_feb,
  m.kit_datepicker_month_mar,
  m.kit_datepicker_month_apr,
  m.kit_datepicker_month_may,
  m.kit_datepicker_month_jun,
  m.kit_datepicker_month_jul,
  m.kit_datepicker_month_aug,
  m.kit_datepicker_month_sep,
  m.kit_datepicker_month_oct,
  m.kit_datepicker_month_nov,
  m.kit_datepicker_month_dec,
]

export function isDateStringValid(
  text: string,
  formatStr: string = 'dd/MM/yyyy',
): boolean {
  const parsed = parseDate(text, formatStr)
  if (!parsed) return false

  const formatted = formatDate(parsed, formatStr)
  return formatted === text
}

export function formatDate(
  date: Date | null,
  formatStr: string = 'dd/MM/yyyy',
): string {
  if (!date || !isValidDate(date)) return ''
  return formatInstantIn(date, formatStr, BROWSER_TIME_ZONE)
}

export function parseDate(
  text: string,
  formatStr: string = 'dd/MM/yyyy',
): Date | null {
  if (!text || text.trim() === '') return null

  // The picker works in local days, the browser ones. A format or text that does not
  // match gives an invalid `DateTime`, never an error
  // (_doc-lib/luxon.md#parsing, https://moment.github.io/luxon/docs/parsing.md).
  const parsed = DateTime.fromFormat(text, formatStr, {
    zone: BROWSER_TIME_ZONE,
    locale: getLocale(),
  })
  if (!parsed.isValid) return null
  return parsed.toJSDate()
}

// Luxon date token that becomes a digit in the mask (`9`); the rest of the format
// is literal, escaped so it becomes neither a definition nor an engine group
// (_doc-lib/use-mask-input.md#tutorial-basics/static-mask).
const DATE_TOKEN = /[dMyHms]/

function toMaskLiteral(text: string): string {
  return Array.from(text, (char) => `\\${char}`).join('')
}

/** The `use-mask-input` mask in the display format (`dd/MM/yyyy` -> `99/99/9999`). */
export function toDateMask(formatStr: string = 'dd/MM/yyyy'): string {
  return Array.from(formatStr, (char) => {
    if (DATE_TOKEN.test(char)) return '9'
    return toMaskLiteral(char)
  }).join('')
}

/** Both range dates in a single mask: what goes past the 1st goes to the 2nd. */
export function toDateRangeMask(
  formatStr: string = 'dd/MM/yyyy',
  separator: string = '~',
): string {
  const single = toDateMask(formatStr)
  return `${single}${toMaskLiteral(` ${separator} `)}${single}`
}

export type DateRange = {
  readonly startDate: Date | null
  readonly endDate: Date | null
}

export function formatDateRange(
  start: Date | null,
  end: Date | null,
  formatStr: string = 'dd/MM/yyyy',
  separator: string = '~',
): string {
  if (!start && !end) return ''

  const startStr = formatDate(start, formatStr)
  const endStr = formatDate(end, formatStr)

  if (startStr && endStr) {
    return `${startStr} ${separator} ${endStr}`
  }

  return startStr || endStr
}

export function parseDateRange(
  text: string,
  formatStr: string = 'dd/MM/yyyy',
  separator: string = '~',
): DateRange {
  const parts = text.split(separator).map((p) => p.trim())
  const [startText, endText] = parts

  if (parts.length === 2 && startText !== undefined && endText !== undefined) {
    return {
      startDate: parseDate(startText, formatStr),
      endDate: parseDate(endText, formatStr),
    }
  }

  if (parts.length === 1 && parts[0]) {
    const date = parseDate(parts[0], formatStr)
    return { startDate: date, endDate: date }
  }

  return { startDate: null, endDate: null }
}
