import { describe, expect, it } from 'vitest'

import { validateTableRowsSearch } from './-search'

describe('validateTableRowsSearch', () => {
  it('reads page and trashed', () => {
    const search = validateTableRowsSearch({ page: 2, trashed: true })
    expect(search.page).toBe(2)
    expect(search.trashed).toBe(true)
  })

  it('floors an invalid page at 1', () => {
    expect(validateTableRowsSearch({ page: -1 }).page).toBe(1)
  })
})
