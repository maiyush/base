import { describe, expect, it } from 'vitest'

import { DateFake } from '#services/date/date.fake'

import ErrorLogFilterService from './error-log-filter.service'

/**
 * The filter left the `paginated` use-case to also serve
 * `/error-logs/stats`. The cards only match the table if both routes
 * build exactly the same criterion from the same query string. What
 * the criterion becomes in the database belongs to `ErrorLogRepository` (contract test).
 */
describe('ErrorLogFilterService', () => {
  const filter = new ErrorLogFilterService(
    new DateFake(new Date('2026-10-16T12:00:00Z')),
  )

  it('without a filter, no cut beyond the repository one', () => {
    expect(filter.build({})).toEqual({
      statuses: [],
      search: undefined,
      period: { from: null, to: null },
      resolved: undefined,
    })
  })

  it('status CSV keeps only the integers', () => {
    expect(filter.build({ statuses: '404, 500,abc,4.5' }).statuses).toEqual([
      404, 500,
    ])
  })

  it('CSV without any integer does not filter by status', () => {
    expect(filter.build({ statuses: 'abc' }).statuses).toEqual([])
  })

  it('date range over `createdAt`, discarding an invalid date', () => {
    const criteria = filter.build({
      'date-from': '2026-10-01T03:00:00.000Z',
      'date-to': 'nao-e-data',
    })

    expect(criteria.period).toEqual({
      from: new Date('2026-10-01T03:00:00.000Z'),
      to: null,
    })
  })

  it('search and `resolved` pass as they came', () => {
    expect(filter.build({ search: 'a.b', resolved: false })).toMatchObject({
      search: 'a.b',
      resolved: false,
    })
  })
})
