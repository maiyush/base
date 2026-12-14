import { describe, expect, it } from 'vitest'

import {
  eventOccursOnDay,
  formatEventTimeRange,
  roundUpToHalfHour,
  toDateTimeLocalInputValue,
} from './calendar-helpers'
import type { CalendarEventItem } from './calendar-helpers'
import { makeRow } from './test-factories'

describe('roundUpToHalfHour', () => {
  it('14:37 becomes 15:00', () => {
    const rounded = roundUpToHalfHour(new Date(2026, 9, 6, 14, 37, 12))
    expect(rounded.getHours()).toBe(15)
    expect(rounded.getMinutes()).toBe(0)
  })

  it('14:05 becomes 14:30', () => {
    const rounded = roundUpToHalfHour(new Date(2026, 9, 6, 14, 5))
    expect(rounded.getHours()).toBe(14)
    expect(rounded.getMinutes()).toBe(30)
  })

  it('an already round time stays as is', () => {
    const value = new Date(2026, 9, 6, 9, 30)
    expect(roundUpToHalfHour(value).getTime()).toBe(value.getTime())
  })
})

describe('calendar day math (browser time zone)', () => {
  function eventBetween(start: Date, end: Date): CalendarEventItem {
    const row = makeRow()
    return {
      row,
      rowId: row._id,
      title: 'Evento',
      description: '',
      start,
      end,
      color: '#2563eb',
      colorLabel: null,
      participants: [],
    }
  }

  it('writes the range in the local wall clock', () => {
    const sameDay = eventBetween(
      new Date(2026, 9, 6, 9, 0),
      new Date(2026, 9, 6, 9, 30),
    )
    expect(formatEventTimeRange(sameDay)).toBe('09:00 - 09:30')
    const twoDays = eventBetween(
      new Date(2026, 9, 6, 22, 0),
      new Date(2026, 9, 7, 1, 0),
    )
    expect(formatEventTimeRange(twoDays)).toBe('06/10 22:00 - 07/10 01:00')
  })

  it('places an event on each local day it touches, and not on the next', () => {
    const event = eventBetween(
      new Date(2026, 9, 6, 23, 0),
      new Date(2026, 9, 7, 0, 30),
    )
    expect(eventOccursOnDay(event, new Date(2026, 9, 6))).toBe(true)
    expect(eventOccursOnDay(event, new Date(2026, 9, 7))).toBe(true)
    expect(eventOccursOnDay(event, new Date(2026, 9, 8))).toBe(false)
  })

  it('fills the datetime-local input, empty for an invalid date', () => {
    expect(toDateTimeLocalInputValue(new Date(2026, 9, 6, 14, 5))).toBe(
      '2026-10-06T14:05',
    )
    expect(toDateTimeLocalInputValue(new Date(Number.NaN))).toBe('')
    expect(toDateTimeLocalInputValue(null)).toBe('')
  })
})
