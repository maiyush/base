import { describe, expect, it } from 'vitest'

import FieldFilterService from '#services/field-filter/field-filter.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * CPF, CNPJ and phone store only the digits (6.106): the filter compares the
 * digits of the term, with or without the typed mask.
 */
const service = fromContainer<FieldFilterService>(FieldFilterService)

function matches(search: string, stored: string): boolean {
  const { $regex, $options } = service().masked(search)
  return new RegExp($regex, $options).test(stored)
}

describe('FieldFilterService.masked', () => {
  it('finds the stored digits by the masked or the bare term', () => {
    expect(matches('529.982.247-25', '52998224725')).toBe(true)
    expect(matches('529.982', '52998224725')).toBe(true)
    expect(matches('(11) 9345', '11934567890')).toBe(true)
    expect(matches('11222333', '11222333000181')).toBe(true)
  })

  it('does not match other digits', () => {
    expect(matches('123.456', '52998224725')).toBe(false)
  })
})
