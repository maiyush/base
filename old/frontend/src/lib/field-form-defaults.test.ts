import { describe, expect, it } from 'vitest'

import { FIELD_FORMAT, FIELD_TYPE } from './entity'
import {
  defaultFormatForFieldType,
  fieldCreateFormDefaultValues,
} from './field-form-defaults'

describe('defaultFormatForFieldType', () => {
  it('short text starts as alphanumeric', () => {
    expect(defaultFormatForFieldType(FIELD_TYPE.TEXT_SHORT)).toBe(
      FIELD_FORMAT.ALPHA_NUMERIC,
    )
  })

  it('long text starts as plain text', () => {
    expect(defaultFormatForFieldType(FIELD_TYPE.TEXT_LONG)).toBe(
      FIELD_FORMAT.PLAIN_TEXT,
    )
  })

  it('date starts as dd/MM/yyyy', () => {
    expect(defaultFormatForFieldType(FIELD_TYPE.DATE)).toBe('dd/MM/yyyy')
  })

  it('a type without format stays empty', () => {
    expect(defaultFormatForFieldType(FIELD_TYPE.DROPDOWN)).toBe('')
    expect(defaultFormatForFieldType('')).toBe('')
  })
})

describe('fieldCreateFormDefaultValues', () => {
  it('relationship starts in ascending order', () => {
    expect(fieldCreateFormDefaultValues.relationship.order).toBe('asc')
  })
})
