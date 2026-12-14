import { describe, expect, it } from 'vitest'

import { MaskedText } from './masked-text.js'

describe('MaskedText', () => {
  it('knows the formats and the rules that store digits only', () => {
    expect(MaskedText.has('CPF')).toBe(true)
    expect(MaskedText.has('IS_PHONE')).toBe(true)
    expect(MaskedText.has('EMAIL')).toBe(false)
    expect(MaskedText.has(null)).toBe(false)
  })

  it('parse goes by the format, and leaves other formats alone', () => {
    expect(MaskedText.parse('CNPJ', '11.222.333/0001-81')).toBe(
      '11222333000181',
    )
    expect(MaskedText.parse('IS_CPF', '529.982.247-25')).toBe('52998224725')
    expect(MaskedText.parse('EMAIL', '529.982.247-25')).toBe('529.982.247-25')
  })

  it('stored is the parse of an input text', () => {
    expect(MaskedText.stored('PHONE', '(11) 3456-7890')).toBe('1134567890')
    expect(MaskedText.stored('PHONE', '(11) 3456')).toBe('(11) 3456')
  })

  it('display puts the stored digits back in the mask', () => {
    expect(MaskedText.display('PHONE', '1134567890')).toBe('(11) 3456-7890')
    expect(MaskedText.display('URL', '1134567890')).toBe('1134567890')
  })

  it('searchTerm keeps the digits of what was typed', () => {
    expect(MaskedText.searchTerm('529.982')).toBe('529982')
    expect(MaskedText.searchTerm('ana')).toBe('ana')
  })
})
