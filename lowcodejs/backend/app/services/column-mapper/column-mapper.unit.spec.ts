import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import type { ColumnMapping } from '#services/column-mapper/column-mapper.service'
import ColumnMapperService from '#services/column-mapper/column-mapper.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The spreadsheet date is read by the format chosen in the mapping. With
 * `new Date("01/03/2026")` the American standard always applied: whoever chose
 * dd/MM/yyyy got January 3 instead of March 1 (TBL-03).
 */
describe('ColumnMapper spreadsheet dates', () => {
  // The real graph, through the same production registry (`di-registry`).
  const mapper = fromContainer<ColumnMapperService>(ColumnMapperService)

  function mapping(format: Field['format']): ColumnMapping {
    return {
      config: Object.assign(Object.create(null), { index: 0 }),
      field: FieldFactory.makeField({
        slug: 'data',
        type: FIELD_TYPE.DATE,
        format,
      }),
      valueToId: new Map(),
    }
  }

  function mapped(cell: string, format: Field['format']): unknown {
    return mapper().mapRow([cell], [mapping(format)]).data
  }

  it('dd/MM/yyyy le o dia primeiro', () => {
    const iso = mapped('01/03/2026', FIELD_FORMAT.DD_MM_YYYY)
    expect(typeof iso).toBe('string')
    const date = new Date(String(iso))
    expect(date.getMonth()).toBe(2)
    expect(date.getDate()).toBe(1)
  })

  it('date-only field stores the day at noon UTC, not at UTC midnight', () => {
    // UTC midnight is the previous day in Brazil: the wizard stored 05/10 and the list
    // showed 04/10.
    expect(mapped('05/10/2026', FIELD_FORMAT.DD_MM_YYYY)).toBe(
      '2026-10-05T12:00:00.000Z',
    )
    expect(mapped('2026-10-05', FIELD_FORMAT.YYYY_MM_DD_DASH)).toBe(
      '2026-10-05T12:00:00.000Z',
    )
  })

  it('ISO still applies, and an invalid date stays out', () => {
    expect(mapped('2026-03-01T00:00:00.000Z', FIELD_FORMAT.DD_MM_YYYY)).toBe(
      '2026-03-01T12:00:00.000Z',
    )
    expect(mapped('data-ruim', FIELD_FORMAT.DD_MM_YYYY)).toBeUndefined()
  })
})
