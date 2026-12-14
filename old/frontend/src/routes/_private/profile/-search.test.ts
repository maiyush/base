import { describe, expect, it } from 'vitest'

import { validateProfileSearch } from './-search'

describe('validateProfileSearch', () => {
  it('keeps the confirmation code of the e-mail link', () => {
    expect(validateProfileSearch({ 'confirm-email': 'abc_123-XYZ' })).toEqual({
      'confirm-email': 'abc_123-XYZ',
    })
  })

  it('drops an empty or missing code, and anything else in the URL', () => {
    expect(validateProfileSearch({ 'confirm-email': '  ' })).toEqual({})
    expect(validateProfileSearch({ other: 'x' })).toEqual({})
  })

  it('caps the code at the size the API accepts', () => {
    const code = validateProfileSearch({ 'confirm-email': 'a'.repeat(500) })

    expect(code['confirm-email']).toHaveLength(200)
  })
})
