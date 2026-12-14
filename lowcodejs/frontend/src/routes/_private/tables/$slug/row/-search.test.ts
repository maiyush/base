import { describe, expect, it } from 'vitest'

import { legacyRowTarget, validateRowNewSearch } from './-search'

describe('validateRowNewSearch', () => {
  it('keeps the category and drops an empty one', () => {
    expect(validateRowNewSearch({ category: 'c1' })).toEqual({ category: 'c1' })
    expect(validateRowNewSearch({ category: ' ' })).toEqual({
      category: undefined,
    })
  })
})

describe('legacyRowTarget', () => {
  it('reads the record and the mode, keeping every other param', () => {
    expect(
      legacyRowTarget({ _id: 'r1', mode: 'edit', tab: 'files', page: 2 }),
    ).toEqual({ rowId: 'r1', mode: 'edit', search: { tab: 'files', page: 2 } })
  })

  it('has no record when the old URL was the create form', () => {
    expect(legacyRowTarget({ category: 'c1' })).toEqual({
      rowId: undefined,
      mode: undefined,
      search: { category: 'c1' },
    })
  })

  it('drops an unknown mode', () => {
    expect(legacyRowTarget({ _id: 'r1', mode: 'foo' }).mode).toBeUndefined()
  })
})
