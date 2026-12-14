// @vitest-environment jsdom
import { formatWithMask } from 'use-mask-input'
import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatDateRange,
  isDateStringValid,
  parseDate,
  parseDateRange,
  toDateMask,
  toDateRangeMask,
} from './datepicker-utils'

describe('datepicker-utils', () => {
  it('parses the typed text as a local day in the mask', () => {
    expect(parseDate('05/10/2026')).toEqual(new Date(2026, 9, 5))
    expect(parseDate('2026-10-05 14:30:00', 'yyyy-MM-dd HH:mm:ss')).toEqual(
      new Date(2026, 9, 5, 14, 30),
    )
    expect(parseDate('10/05/2026', 'MM/dd/yyyy')).toEqual(new Date(2026, 9, 5))
  })

  it('rejects an impossible or empty date instead of throwing', () => {
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('not a date')).toBeNull()
    expect(parseDate('   ')).toBeNull()
    expect(parseDate('05/10/2026', 'not-a-mask')).toBeNull()
  })

  it('writes the mask and checks the round trip', () => {
    expect(
      formatDate(new Date(2026, 0, 5, 9, 7, 3), 'dd/MM/yyyy HH:mm:ss'),
    ).toBe('05/01/2026 09:07:03')
    expect(formatDate(null)).toBe('')
    expect(formatDate(new Date(Number.NaN))).toBe('')
    expect(isDateStringValid('05/10/2026')).toBe(true)
    expect(isDateStringValid('5/10/2026')).toBe(false)
  })

  it('reads and writes a range', () => {
    const start = new Date(2026, 11, 31)
    const end = new Date(2027, 0, 2)
    expect(formatDateRange(start, end)).toBe('31/12/2026 ~ 02/01/2027')
    expect(parseDateRange('31/12/2026 ~ 02/01/2027')).toEqual({
      startDate: start,
      endDate: end,
    })
  })

  it('masks the typed digits in the shape of the display format', () => {
    expect(formatWithMask('05102026', toDateMask('dd/MM/yyyy'))).toBe(
      '05/10/2026',
    )
    expect(formatWithMask('20261005', toDateMask('yyyy-MM-dd'))).toBe(
      '2026-10-05',
    )
    expect(
      formatWithMask('05102026143000', toDateMask('dd/MM/yyyy HH:mm:ss')),
    ).toBe('05/10/2026 14:30:00')
  })

  it('masks a range, the digits past the first date going to the second', () => {
    const mask = toDateRangeMask('dd/MM/yyyy', '~')
    const typed = formatWithMask('3112202602012027', mask)
    expect(typed).toBe('31/12/2026 ~ 02/01/2027')
    expect(parseDateRange(typed)).toEqual({
      startDate: new Date(2026, 11, 31),
      endDate: new Date(2027, 0, 2),
    })
  })
})
