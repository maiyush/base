import { describe, expect, it } from 'vitest'

import {
  formatFieldDate,
  isDateOnlyFormat,
  readFieldDate,
  writeFieldDate,
} from './date-only'
import { toLocalISODay } from './local-calendar'

describe('date-only', () => {
  it('recognizes a date-only mask', () => {
    expect(isDateOnlyFormat('dd/MM/yyyy')).toBe(true)
    expect(isDateOnlyFormat(null)).toBe(true)
    expect(isDateOnlyFormat('dd/MM/yyyy HH:mm:ss')).toBe(false)
  })

  it('reads the UTC day of what is already stored, in any time zone', () => {
    for (const stored of [
      '2026-10-05T00:00:00.000Z',
      '2026-10-05T03:00:00.000Z',
      '2026-10-05T12:00:00.000Z',
    ]) {
      expect(toLocalISODay(readFieldDate(stored, 'dd/MM/yyyy'))).toBe(
        '2026-10-05',
      )
    }
  })

  it('stores the chosen day at UTC noon', () => {
    expect(writeFieldDate(new Date(2026, 9, 5), 'dd/MM/yyyy')).toBe(
      '2026-10-05T12:00:00.000Z',
    )
  })

  it('a field with time stays an instant', () => {
    const instant = new Date('2026-10-05T17:30:00.000Z')
    expect(writeFieldDate(instant, 'dd/MM/yyyy HH:mm:ss')).toBe(
      '2026-10-05T17:30:00.000Z',
    )
    expect(
      readFieldDate('2026-10-05T17:30:00.000Z', 'dd/MM/yyyy HH:mm:ss'),
    ).toEqual(instant)
  })
})

describe('formatFieldDate', () => {
  it('the calendar day comes from the UTC day, in any time zone', () => {
    expect(formatFieldDate('2026-10-13T00:00:00.000Z', 'dd/MM/yyyy')).toBe(
      '13/10/2026',
    )
  })

  it('a field with time is an instant in the display time zone', () => {
    expect(
      formatFieldDate('2026-10-13T15:30:00.000Z', 'dd/MM/yyyy HH:mm:ss'),
    ).toBe('13/10/2026 12:30:00')
  })
})
