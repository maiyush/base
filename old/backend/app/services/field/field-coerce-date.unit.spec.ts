import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import FieldService from '#services/field/field.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The CSV import passed the date through `new Date(raw)`: `01/02/2026` became January
 * 2 (American MM/dd) and `24/09/2026` was not even read. Then, the date without time
 * was stored as a midnight (UTC, and later that of `APP_TIMEZONE`), and a
 * browser in another time zone showed the previous day. A date-only field keeps the
 * **day**, at noon UTC; a field with time keeps the instant in the instance
 * time zone (default America/Sao_Paulo, UTC-3).
 */
// The real graph, through the same production registry (`di-registry`).
const field = fromContainer<FieldService>(FieldService)

const DATE_FIELD = FieldFactory.makeField({
  type: FIELD_TYPE.DATE,
  format: null,
})

const DATETIME_FIELD = FieldFactory.makeField({
  type: FIELD_TYPE.DATE,
  format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
})

describe('field > spreadsheet date coerce', () => {
  it('dd/MM/yyyy is day/month, not month/day', () => {
    expect(field().coerce('01/02/2026', DATE_FIELD)).toBe(
      '2026-02-01T12:00:00.000Z',
    )
    expect(field().coerce('24/09/2026', DATE_FIELD)).toBe(
      '2026-09-24T12:00:00.000Z',
    )
  })

  it('20/10/2026 is day 20 in any time zone (noon UTC)', () => {
    expect(field().coerce('20/10/2026', DATE_FIELD)).toBe(
      '2026-10-20T12:00:00.000Z',
    )
  })

  it('field with time: the instant in the instance time zone', () => {
    expect(field().coerce('24/09/2026 14:30', DATETIME_FIELD)).toBe(
      '2026-09-24T17:30:00.000Z',
    )
    expect(field().coerce('2026-09-24', DATETIME_FIELD)).toBe(
      '2026-09-24T03:00:00.000Z',
    )
  })

  it('field with time reads in the importer time zone, as the export wrote', () => {
    // 14:30 in UTC-5 is 19:30Z; in the instance time zone it would become 17:30Z.
    expect(
      field().coerce(
        '20/10/2026 14:30:00',
        DATETIME_FIELD,
        undefined,
        'America/Eirunepe',
      ),
    ).toBe('2026-10-20T19:30:00.000Z')
    // A date-only field ignores the time zone: it is the day.
    expect(
      field().coerce('20/10/2026', DATE_FIELD, undefined, 'America/Eirunepe'),
    ).toBe('2026-10-20T12:00:00.000Z')
  })

  it('date-only field discards the time and keeps the day', () => {
    expect(field().coerce('24/09/2026 14:30', DATE_FIELD)).toBe(
      '2026-09-24T12:00:00.000Z',
    )
    expect(field().coerce('2026-09-24T10:00:00.000Z', DATE_FIELD)).toBe(
      '2026-09-24T12:00:00.000Z',
    )
  })

  it('a day outside the calendar stays raw, for the validation to refuse', () => {
    expect(field().coerce('31/02/2026', DATE_FIELD)).toBe('31/02/2026')
  })

  it('ISO without time is also the day; with time in a field with time, the instant', () => {
    expect(field().coerce('2026-09-24', DATE_FIELD)).toBe(
      '2026-09-24T12:00:00.000Z',
    )
    expect(field().coerce('2026-09-24T10:00:00.000Z', DATETIME_FIELD)).toBe(
      '2026-09-24T10:00:00.000Z',
    )
  })
})
