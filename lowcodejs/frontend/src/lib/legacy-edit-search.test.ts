import { describe, expect, it } from 'vitest'

import {
  legacyEditRedirectSearch,
  validateLegacyEditSearch,
} from './legacy-edit-search'

describe('validateLegacyEditSearch', () => {
  it('keeps the old edit mode', () => {
    expect(validateLegacyEditSearch({ mode: 'edit' })).toEqual({ mode: 'edit' })
  })

  it('leaves mode empty when the URL has none', () => {
    expect(validateLegacyEditSearch({})).toEqual({ mode: undefined })
  })
})

describe('legacyEditRedirectSearch', () => {
  it('returns nothing when the URL did not ask for edit', () => {
    expect(legacyEditRedirectSearch({})).toBeUndefined()
    expect(legacyEditRedirectSearch({ mode: 'foo' })).toBeUndefined()
  })

  it('drops mode and keeps every other param', () => {
    expect(
      legacyEditRedirectSearch({ mode: 'edit', tab: 'access', page: 2 }),
    ).toEqual({ tab: 'access', page: 2 })
  })
})
