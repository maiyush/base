import { describe, expect, it } from 'vitest'

import FieldService from '#services/field/field.service'
import { fromContainer } from '#tests/di-fixtures'

/**
 * The script `field.set()` passes the value through `infer`. "0012" (ZIP code, code,
 * registration) became the number 12, and a long document lost digits to the
 * double rounding.
 */
// The real graph, through the same production registry (`di-registry`).
const field = fromContainer<FieldService>(FieldService)

describe('field > infer', () => {
  it('keeps a number with a leading zero as text', () => {
    expect(field().infer('0012')).toBe('0012')
    expect(field().infer('-007')).toBe('-007')
  })

  it('keeps as text an integer the double cannot represent', () => {
    expect(field().infer('12345678901234567')).toBe('12345678901234567')
  })

  it('keeps converting what loses nothing', () => {
    expect(field().infer('0')).toBe(0)
    expect(field().infer('0.5')).toBe(0.5)
    expect(field().infer('42')).toBe(42)
    expect(field().infer('true')).toBe(true)
  })
})
