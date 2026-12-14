import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  eachLocalDay,
  endOfLocal,
  isLocalWeekend,
  isSameLocal,
  localDaysBetween,
  localISOWeek,
  parseLocalISO,
  shiftLocalDate,
  startOfLocal,
  toLocalISODay,
} from './local-calendar'

// The helpers follow the browser time zone. New York has DST (spring forward
// on 2026-03-08, fall back on 2026-11-01), so the day math is tested across it.
const previousTimeZone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'America/New_York'
})
afterAll(() => {
  process.env.TZ = previousTimeZone
})

describe('local-calendar', () => {
  it('adds calendar days across DST without drifting the wall clock', () => {
    // Guard: the zone switch took effect (EST before, EDT after).
    expect(new Date(2026, 2, 7).getTimezoneOffset()).toBe(300)
    expect(new Date(2026, 2, 9).getTimezoneOffset()).toBe(240)
    const beforeSpring = new Date(2026, 2, 7, 10, 0)
    const next = shiftLocalDate(beforeSpring, { days: 2 })
    expect(next.getDate()).toBe(9)
    expect(next.getHours()).toBe(10)

    const beforeFall = new Date(2026, 9, 31, 10, 0)
    const back = shiftLocalDate(beforeFall, { days: 1 })
    expect(back.getDate()).toBe(1)
    expect(back.getHours()).toBe(10)
  })

  it('counts whole days across DST (23h and 25h days count as one)', () => {
    expect(localDaysBetween(new Date(2026, 2, 7), new Date(2026, 2, 10))).toBe(
      3,
    )
    expect(localDaysBetween(new Date(2026, 9, 31), new Date(2026, 10, 2))).toBe(
      2,
    )
    expect(localDaysBetween(new Date(2026, 2, 10), new Date(2026, 2, 7))).toBe(
      -3,
    )
    // A partial day does not count.
    expect(
      localDaysBetween(new Date(2026, 0, 1, 12), new Date(2026, 0, 2, 11)),
    ).toBe(0)
  })

  it('lists every day of an interval, inclusive, across DST', () => {
    const days = eachLocalDay(new Date(2026, 2, 7, 15), new Date(2026, 2, 9))
    expect(days.map((day) => day.getDate())).toEqual([7, 8, 9])
    expect(days.every((day) => day.getHours() === 0)).toBe(true)
  })

  it('bounds the day, the ISO week (Monday) and the month', () => {
    const wednesday = new Date(2026, 9, 14, 13, 30)
    expect(startOfLocal(wednesday, 'day')).toEqual(new Date(2026, 9, 14))
    expect(endOfLocal(wednesday, 'day')).toEqual(
      new Date(2026, 9, 14, 23, 59, 59, 999),
    )
    expect(startOfLocal(wednesday, 'week')).toEqual(new Date(2026, 9, 12))
    expect(endOfLocal(wednesday, 'week')).toEqual(
      new Date(2026, 9, 18, 23, 59, 59, 999),
    )
    expect(startOfLocal(wednesday, 'month')).toEqual(new Date(2026, 9, 1))
    expect(endOfLocal(wednesday, 'month')).toEqual(
      new Date(2026, 9, 31, 23, 59, 59, 999),
    )
  })

  it('compares by local day, week and month', () => {
    expect(
      isSameLocal(
        new Date(2026, 9, 14, 0, 1),
        new Date(2026, 9, 14, 23),
        'day',
      ),
    ).toBe(true)
    expect(
      isSameLocal(new Date(2026, 9, 14, 23), new Date(2026, 9, 15, 0), 'day'),
    ).toBe(false)
    expect(
      isSameLocal(new Date(2026, 9, 12), new Date(2026, 9, 18), 'week'),
    ).toBe(true)
    expect(
      isSameLocal(new Date(2026, 9, 18), new Date(2026, 9, 19), 'week'),
    ).toBe(false)
  })

  it('knows the weekend', () => {
    expect(isLocalWeekend(new Date(2026, 9, 17))).toBe(true)
    expect(isLocalWeekend(new Date(2026, 9, 18))).toBe(true)
    expect(isLocalWeekend(new Date(2026, 9, 19))).toBe(false)
  })

  it('writes the ISO week, with the ISO week year at the boundary', () => {
    expect(localISOWeek(new Date(2026, 9, 14))).toBe('2026-W42')
    // 2027-01-01 is a Friday: still week 53 of 2026.
    expect(localISOWeek(new Date(2027, 0, 1))).toBe('2026-W53')
  })

  it('round-trips the local ISO day and rejects invalid input', () => {
    expect(toLocalISODay(new Date(2026, 9, 5, 23, 59))).toBe('2026-10-05')
    expect(parseLocalISO('2026-10-05')).toEqual(new Date(2026, 9, 5))
    expect(parseLocalISO('2026-10-05T14:30')).toEqual(
      new Date(2026, 9, 5, 14, 30),
    )
    expect(parseLocalISO('2026-02-30')).toBeNull()
    expect(parseLocalISO('')).toBeNull()
    expect(toLocalISODay(new Date(Number.NaN))).toBe('')
  })
})
