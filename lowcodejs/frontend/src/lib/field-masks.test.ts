import { describe, expect, it } from 'vitest'

import { FIELD_FORMAT } from './entity'
import {
  CNPJ_MASK,
  CPF_MASK,
  PHONE_MASK,
  getInputModeForFormat,
  getInputTypeForFormat,
  getMaskConfig,
  isFormatMasked,
  isPasswordFormat,
} from './field-masks'

describe('field-masks', () => {
  it('maps phone, CPF and CNPJ to their mask and nothing else', () => {
    expect(getMaskConfig(FIELD_FORMAT.PHONE)).toBe(PHONE_MASK)
    expect(getMaskConfig(FIELD_FORMAT.CPF)).toBe(CPF_MASK)
    expect(getMaskConfig(FIELD_FORMAT.CNPJ)).toBe(CNPJ_MASK)
    expect(getMaskConfig(FIELD_FORMAT.EMAIL)).toBeNull()
    expect(getMaskConfig(null)).toBeNull()
    expect(isFormatMasked(FIELD_FORMAT.CPF)).toBe(true)
    expect(isFormatMasked(undefined)).toBe(false)
  })

  it('gives each format its input type and mode', () => {
    expect(getInputTypeForFormat(FIELD_FORMAT.EMAIL)).toBe('email')
    expect(getInputTypeForFormat(FIELD_FORMAT.URL)).toBe('url')
    expect(getInputTypeForFormat(FIELD_FORMAT.INTEGER)).toBe('text')
    expect(getInputModeForFormat(FIELD_FORMAT.INTEGER)).toBe('numeric')
    expect(getInputModeForFormat(FIELD_FORMAT.PHONE)).toBe('tel')
    expect(getInputModeForFormat(null)).toBeUndefined()
  })

  it('recognises the password format', () => {
    expect(isPasswordFormat(FIELD_FORMAT.PASSWORD)).toBe(true)
    expect(isPasswordFormat(FIELD_FORMAT.EMAIL)).toBe(false)
  })
})
