import { describe, expect, it } from 'vitest'

import { asVisibilityArray } from './_shared.visibility'

describe('asVisibilityArray', () => {
  it('wraps the value in the array a DROPDOWN field stores', () => {
    expect(asVisibilityArray('PUBLIC')).toEqual(['PUBLIC'])
  })
})
