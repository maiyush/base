import { describe, expect, it } from 'vitest'

import {
  TEXT_SORT_COLLATION,
  TextCollation,
} from '#repositories/shared/text-collation'

/**
 * System lists (tables, users, menus, groups) sorted text byte by
 * byte: uppercase before lowercase, and "cloneCategorias" came after
 * "Todos". The collation only goes in when the order is by text — date and id stay
 * on the collection index.
 */
describe('textSortCollation', () => {
  it('order by name takes the case-insensitive numeric pt collation', () => {
    expect(TextCollation.textSortCollation({ name: 'asc' })).toEqual({
      locale: 'pt',
      numericOrdering: true,
      strength: 2,
    })
  })

  it('email and slug are also text', () => {
    expect(TextCollation.textSortCollation({ email: 'desc' })).toBe(
      TEXT_SORT_COLLATION,
    )
    expect(TextCollation.textSortCollation({ slug: 'asc' })).toBe(
      TEXT_SORT_COLLATION,
    )
  })

  it('date, id and position take no collation', () => {
    expect(
      TextCollation.textSortCollation({ createdAt: 'desc' }),
    ).toBeUndefined()
    expect(
      TextCollation.textSortCollation({ updatedAt: 'asc', _id: 'asc' }),
    ).toBeUndefined()
    expect(TextCollation.textSortCollation({ order: 'asc' })).toBeUndefined()
    expect(
      TextCollation.textSortCollation({ trashedAt: 'desc' }),
    ).toBeUndefined()
  })

  it('empty order takes no collation', () => {
    expect(TextCollation.textSortCollation({})).toBeUndefined()
  })

  it('composite text with id tie-break takes the collation', () => {
    expect(TextCollation.textSortCollation({ name: 'asc', _id: 'asc' })).toBe(
      TEXT_SORT_COLLATION,
    )
  })

  it('the same rule RowQueryService uses for rows', () => {
    expect(TextCollation.textSortCollation({ 'campo-texto': 1 })).toBe(
      TEXT_SORT_COLLATION,
    )
    expect(TextCollation.textSortCollation({ createdAt: -1 })).toBeUndefined()
  })
})
