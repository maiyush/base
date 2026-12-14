import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DateContract } from '#services/date/date.contract'
import DateService from '#services/date/date.service'
import { Env } from '#start/env'
import { fromContainer } from '#tests/di-fixtures'

const service = fromContainer<DateContract>(DateService)

describe('DateService (Luxon)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // 01:30 UTC on Nov 1st is still Oct 31st in America/Sao_Paulo.
    vi.setSystemTime(new Date('2026-11-01T01:30:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs the suite in the instance zone it asserts on', () => {
    expect(Env.APP_TIMEZONE).toBe('America/Sao_Paulo')
  })

  it('reads text without offset as UTC, never as the machine zone', () => {
    expect(service().parse('2026-10-15T10:00:00')?.toISOString()).toBe(
      '2026-10-15T10:00:00.000Z',
    )
    expect(service().parse('2026-10-15')?.toISOString()).toBe(
      '2026-10-15T00:00:00.000Z',
    )
  })

  it('reads SQL, RFC 2822 and legacy free-form text, refuses garbage', () => {
    expect(service().parse('2026-10-15 10:00:00')?.toISOString()).toBe(
      '2026-10-15T10:00:00.000Z',
    )
    expect(
      service().parse('Thu, 15 Oct 2026 10:00:00 +0000')?.toISOString(),
    ).toBe('2026-10-15T10:00:00.000Z')
    expect(service().parse('2026/10/15')).not.toBeNull()
    expect(service().parse('next tuesday')).toBeNull()
    expect(service().toIso('not a date')).toBe('')
  })

  it('takes the month key in the instance zone', () => {
    expect(service().monthKey(new Date())).toBe('2026-10')
    expect(service().lastMonths(2)).toEqual([
      { key: '2026-09', label: 'Set' },
      { key: '2026-10', label: 'Out' },
    ])
  })

  it('takes the start of today in the requested zone', () => {
    expect(service().startOfTodayIn('Asia/Tokyo').toISOString()).toBe(
      '2026-10-31T15:00:00.000Z',
    )
    expect(service().startOfTodayIn('Not/AZone').toISOString()).toBe(
      '2026-10-31T03:00:00.000Z',
    )
  })

  it('keeps literal letters of a script mask and formats in the zone', () => {
    const instant = new Date('2026-10-15T15:05:09.000Z')
    expect(
      service().formatInZone(
        instant,
        'dd/MM/yyyy às HH:mm:ss',
        Env.APP_TIMEZONE,
      ),
    ).toBe('15/10/2026 às 12:05:09')
    expect(service().formatInZone(instant, 'yyyy-MM-dd HH:mm', 'UTC')).toBe(
      '2026-10-15 15:05',
    )
    expect(service().formatLocal('2026-10-15T15:05:09Z', 'dd/MM HH:mm')).toBe(
      '15/10 12:05',
    )
  })

  it('moves a nonexistent wall time forward across a DST gap', () => {
    // 02:30 does not exist in New York on 2026-03-08: it becomes 03:30 EDT.
    const instant = service().fromZonedParts(
      { year: 2026, month: 3, day: 8, hour: 2, minute: 30 },
      'America/New_York',
    )
    expect(instant.toISOString()).toBe('2026-03-08T07:30:00.000Z')
  })

  it('does calendar math in days and time math in minutes', () => {
    const reference = new Date('2026-03-01T12:00:00.000Z')
    expect(service().addDays(reference, -1).toISOString()).toBe(
      '2026-02-28T12:00:00.000Z',
    )
    expect(service().minutesAgo(10).toISOString()).toBe(
      '2026-11-01T01:20:00.000Z',
    )
    expect(service().minutesSince(new Date('2026-11-01T01:19:30.000Z'))).toBe(
      10.5,
    )
  })

  it('cuts the UTC day and the UTC calendar date', () => {
    expect(service().startOfDay('2026-10-15T23:59:00Z').toISOString()).toBe(
      '2026-10-15T00:00:00.000Z',
    )
    expect(service().endOfDay('2026-10-15').toISOString()).toBe(
      '2026-10-15T23:59:59.999Z',
    )
    expect(service().isoDate(new Date('2026-10-15T23:59:00Z'))).toBe(
      '2026-10-15',
    )
  })
})
