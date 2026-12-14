import { describe, expect, it } from 'vitest'

import FieldFilterService from '#services/field-filter/field-filter.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * A numeric field filter was a text search: "31" matched 31.5 and "31,50" did not
 * find 31.5. Now the typed number matches only the spellings of the same value.
 */
const service = fromContainer<FieldFilterService>(FieldFilterService)

function matches(filter: string, stored: string): boolean {
  const { $regex } = service().number(filter)
  return new RegExp($regex).test(stored)
}

describe('field-filter > number', () => {
  it('"31,50" finds 31.5 and 31.50', () => {
    expect(matches('31,50', '31.5')).toBe(true)
    expect(matches('31,50', '31.50')).toBe(true)
  })

  it('"31" does not match 31.5, but matches 31 and 31.00', () => {
    expect(matches('31', '31.5')).toBe(false)
    expect(matches('31', '31')).toBe(true)
    expect(matches('31', '31.00')).toBe(true)
    expect(matches('31', '131')).toBe(false)
  })

  it('negative and Brazilian thousands', () => {
    expect(matches('-2,5', '-2.5')).toBe(true)
    expect(matches('1.234,56', '1234.56')).toBe(true)
  })

  it('text that is not a number falls into the text search', () => {
    expect(service().number('abc').$options).toBe('i')
  })
})
