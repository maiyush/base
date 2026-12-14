import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An embedded relationship (ids in the row) becomes definition + mirror +
 * links; the row loses the array only when every link exists. A target cited
 * by two rows makes the mirror multiple (N:N).
 */
describe('migration 15: embedded relationship to links', () => {
  it('materializes the definition, the mirror and the links', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const fieldId = new ObjectId()
    await system.collection('fields').insertOne({
      _id: fieldId,
      slug: 'tags',
      type: 'RELATIONSHIP',
      relationship: { table: { slug: 'tags' } },
    })
    const tables = system.collection('tables')
    const { insertedId: postsId } = await tables.insertOne({
      slug: 'posts',
      fields: [fieldId],
    })
    const { insertedId: tagsId } = await tables.insertOne({
      slug: 'tags',
      fields: [],
    })
    const tag = new ObjectId()
    await data.collection('posts').insertMany([
      { titulo: 'a', tags: [tag] },
      { titulo: 'b', tags: [String(tag)] },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '15-migrate-relationship-embedded-to-links',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const definition = await system
      .collection('relationship-definitions')
      .findOne({ 'source.field._id': fieldId })
    expect(definition?.source.table).toEqual({ _id: postsId, slug: 'posts' })
    expect(definition?.target.table).toEqual({ _id: tagsId, slug: 'tags' })
    const mirror = await system
      .collection('fields')
      .findOne({ _id: definition?.target.field._id })
    expect(mirror?.slug).toBe('posts__rel_tags')
    expect(mirror?.multiple).toBe(true)
    expect((await tables.findOne({ _id: tagsId }))?.fields).toEqual([
      mirror?._id,
    ])
    expect(
      (await system.collection('fields').findOne({ _id: fieldId }))
        ?.relationship.relationshipId,
    ).toEqual(definition?._id)

    const links = await system
      .collection('relationship-links')
      .find({ relationshipId: definition?._id })
      .toArray()
    expect(links.map((link) => String(link.targetId))).toEqual([
      String(tag),
      String(tag),
    ])
    const rows = await data
      .collection('posts')
      .find({}, { projection: { _id: 0 } })
      .toArray()
    expect(rows).toEqual([{ titulo: 'a' }, { titulo: 'b' }])
  })
})
