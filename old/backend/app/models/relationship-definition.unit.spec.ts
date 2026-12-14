import { describe, expect, it } from 'vitest'

import { RELATIONSHIP_DEFINITION_MODEL } from '#models/relationship-definition'

/**
 * One live definition per source field. The lock only existed through
 * migration 28, so a database created without it had no lock at all.
 */
describe('relationship-definition > indexes', () => {
  it('declares the unique partial index on source.field._id', () => {
    const unique = RELATIONSHIP_DEFINITION_MODEL.indexes.find(
      (index) => index.options?.name === 'uniq_source_field_not_trashed',
    )
    expect(unique?.keys).toEqual({ 'source.field._id': 1 })
    expect(unique?.options?.unique).toBe(true)
    expect(unique?.options?.partialFilterExpression).toEqual({
      trashed: false,
    })
  })
})
