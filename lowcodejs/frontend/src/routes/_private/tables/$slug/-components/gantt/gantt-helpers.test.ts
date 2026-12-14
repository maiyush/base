import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getBarStyle, parseDate } from './gantt-helpers'

// The Gantt grid runs on local days; New York crosses DST on 2026-03-08.
const previousTimeZone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'America/New_York'
})
afterAll(() => {
  process.env.TZ = previousTimeZone
})

describe('gantt-helpers', () => {
  it('places the bar by whole local days across DST', () => {
    const viewStart = new Date(2026, 2, 1)
    const bar = getBarStyle(
      new Date(2026, 2, 7, 18),
      new Date(2026, 2, 10, 9),
      viewStart,
      10,
      31,
    )
    expect(bar).toEqual({ left: 60, width: 30 })
  })

  it('gives a one-day bar to a task without an end', () => {
    expect(
      getBarStyle(new Date(2026, 2, 1), null, new Date(2026, 2, 1), 10, 31),
    ).toEqual({ left: 0, width: 10 })
  })

  it('reads ISO and drops what is not a date', () => {
    expect(parseDate('2026-03-08T15:00:00.000Z')).toEqual(
      new Date('2026-03-08T15:00:00.000Z'),
    )
    expect(parseDate('nope')).toBeNull()
    expect(parseDate(null)).toBeNull()
  })
})
