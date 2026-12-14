import { describe, expect, it } from 'vitest'

import { TABLE_MODEL } from '#models/table'

/**
 * The slug is the table address (`/tables/:slug`) and the name of the data
 * collection. Uniqueness was only the use-case `slugInUse`, read before the insert:
 * two simultaneous `POST /tables` with the same name passed the read and
 * stored two tables at the same address. The index is the database lock.
 */
describe('table > indexes', () => {
  it('declares the slug unique per environment among the live tables', () => {
    const unique = TABLE_MODEL.indexes.find(
      (index) => index.options?.name === 'uniq_workspace_slug',
    )
    expect(unique?.keys).toEqual({ workspace: 1, slug: 1 })
    expect(unique?.options?.unique).toBe(true)
    expect(unique?.options?.partialFilterExpression).toEqual({
      trashed: false,
    })
  })
})
