import { describe, expect, it } from 'vitest'

import { validateFieldCreateSearch } from './-search'

describe('validateFieldCreateSearch', () => {
  it('keeps a known field type and the group', () => {
    expect(
      validateFieldCreateSearch({ 'field-type': 'TEXT_SHORT', group: 'g' }),
    ).toEqual({ 'field-type': 'TEXT_SHORT', group: 'g' })
  })
})
