import { describe, expect, it } from 'vitest'

import { validateSetupSearch } from './-search'

describe('validateSetupSearch', () => {
  it('reads the blocked step', () => {
    expect(validateSetupSearch({ blocked: 'admin' })).toEqual({
      blocked: 'admin',
    })
  })
})
