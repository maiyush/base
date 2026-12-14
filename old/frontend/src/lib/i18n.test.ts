import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatDateIn,
  formatDateShort,
  formatDisplayDay,
  formatInstantIn,
  formatRelativeTime,
} from './i18n'

describe('formatDisplayDay', () => {
  it('uses the display time zone, not the environment one', () => {
    // 02:00Z on the 13th is still the 12th in Sao Paulo (UTC-3).
    expect(formatDisplayDay('2026-10-13T02:00:00.000Z')).toBe('12/10/2026')
    expect(formatDisplayDay('2026-10-13T15:00:00.000Z')).toBe('13/10/2026')
  })

  it('turns an invalid value into a dash instead of throwing', () => {
    expect(formatDisplayDay('not-a-date')).toBe('-')
  })
})

describe('formatRelativeTime', () => {
  const now = Date.parse('2026-10-13T15:00:00.000Z')

  it('describes the short time since the date', () => {
    expect(formatRelativeTime('2026-10-13T14:59:30.000Z', now)).toBe('agora')
    expect(formatRelativeTime('2026-10-13T14:55:00.000Z', now)).toBe('há 5min')
    expect(formatRelativeTime('2026-10-13T12:00:00.000Z', now)).toBe('há 3h')
    expect(formatRelativeTime('2026-10-11T15:00:00.000Z', now)).toBe('há 2d')
  })

  it('after a week, shows the day in the display time zone', () => {
    expect(formatRelativeTime('2026-10-01T02:00:00.000Z', now)).toBe(
      '30/09/2026',
    )
  })

  it('turns an invalid value into a dash', () => {
    expect(formatRelativeTime('not-a-date', now)).toBe('-')
  })
})

describe('formatDateIn', () => {
  it('writes the pattern in the display time zone, not the environment one', () => {
    expect(
      formatDateIn('2026-10-13T02:05:09.000Z', 'dd/MM/yyyy HH:mm:ss'),
    ).toBe('12/10/2026 23:05:09')
    expect(formatDateShort('2026-10-13T15:00:00.000Z')).toBe('13/10/26 12:00')
    expect(formatDate('2026-10-13T15:00:00.000Z')).toBe(
      '13 de out de 2026 às 12:00:00',
    )
  })

  it('accepts an explicit zone and quoted text', () => {
    expect(
      formatDateIn('2026-10-13T12:00:00.000Z', "EEE, d 'de' MMMM", 'UTC'),
    ).toBe('terça, 13 de outubro')
  })

  it('writes the month without the Intl dot and the weekday without -feira', () => {
    expect(
      formatDateIn('2026-10-13T12:00:00.000Z', 'EEE d MMM yy', 'UTC'),
    ).toBe('terça 13 out 26')
    expect(formatDateIn('2026-10-17T12:00:00.000Z', 'EEE', 'UTC')).toBe(
      'sábado',
    )
  })

  it('accepts a Date', () => {
    expect(
      formatInstantIn(
        new Date('2026-12-31T23:30:00.000Z'),
        'dd/MM/yyyy',
        'UTC',
      ),
    ).toBe('31/12/2026')
  })

  it('crosses the year boundary by the zone', () => {
    // 01:00Z on Jan 1st is still Dec 31st in Sao Paulo.
    expect(formatDateIn('2027-01-01T01:00:00.000Z', 'dd/MM/yyyy')).toBe(
      '31/12/2026',
    )
  })

  it('missing or invalid value becomes a dash', () => {
    expect(formatDateIn(null, 'dd/MM/yyyy')).toBe('-')
    expect(formatDateIn(undefined, 'dd/MM/yyyy')).toBe('-')
    expect(formatDateIn('nao-e-data', 'dd/MM/yyyy')).toBe('-')
    expect(formatInstantIn(new Date(Number.NaN), 'dd/MM/yyyy')).toBe('-')
    expect(
      formatDateIn('2026-10-13T12:00:00.000Z', 'dd/MM/yyyy', 'Nowhere/City'),
    ).toBe('-')
  })
})
