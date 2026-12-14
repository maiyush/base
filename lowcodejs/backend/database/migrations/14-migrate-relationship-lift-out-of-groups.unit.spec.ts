import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { RelationshipMigration } from './_shared.relationship-migration'

/** The embedded id reader that 14 (and 15, 17, 23) uses on each item. */
describe('migration 14: embedded relationship ids', () => {
  it('reads text, ObjectId, a document with _id and a number; drops empty', () => {
    const id = new ObjectId()
    expect(
      RelationshipMigration.toIdArray(['abc', id, { _id: id }, 7, '', null]),
    ).toEqual(['abc', String(id), String(id), '7'])
  })

  it('a loose value becomes a list of one; null becomes an empty list', () => {
    expect(RelationshipMigration.toIdArray('abc')).toEqual(['abc'])
    expect(RelationshipMigration.toIdArray(null)).toEqual([])
    expect(RelationshipMigration.toIdArray(undefined)).toEqual([])
  })
})
