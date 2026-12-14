import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An id that is not an ObjectId in the embedded array counted as a failure: the
 * row was never cleaned, 23's marker was never written, and it swept every
 * relationship on each boot.
 */
describe('migration 23: invalid id in the embedded array', () => {
  it('treats the invalid id as garbage, cleans the row and writes the marker', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)

    const sourceField = new ObjectId()
    const targetField = new ObjectId()
    await system.collection('fields').insertMany([
      {
        _id: sourceField,
        slug: 'tags',
        type: 'RELATIONSHIP',
        multiple: true,
        relationship: { relationshipId: new ObjectId() },
      },
      {
        _id: targetField,
        slug: 'posts',
        type: 'RELATIONSHIP',
        multiple: true,
        relationship: { relationshipId: new ObjectId() },
      },
    ])
    const definition = new ObjectId()
    await system.collection('relationship-definitions').insertOne({
      _id: definition,
      source: {
        table: { _id: new ObjectId(), slug: 'posts' },
        field: { _id: sourceField, slug: 'tags' },
      },
      target: {
        table: { _id: new ObjectId(), slug: 'tags' },
        field: { _id: targetField, slug: 'posts' },
      },
      trashed: false,
    })

    const valid = new ObjectId()
    await data
      .collection('posts')
      .insertOne({ titulo: 'a', tags: [String(valid), 'lixo'] })

    const result = await MigrationScriptHelper.runMigrationScript(
      '23-migrate-relationship-repair-unmaterialized',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.MIGRATION_RELATIONSHIP_REPAIR_AT).toBeInstanceOf(Date)

    const row = await data.collection('posts').findOne({ titulo: 'a' })
    expect(row?.tags).toBeUndefined()
    const links = await system
      .collection('relationship-links')
      .find({ relationshipId: definition })
      .toArray()
    expect(links.map((link) => String(link.targetId))).toEqual([String(valid)])
  })
})
