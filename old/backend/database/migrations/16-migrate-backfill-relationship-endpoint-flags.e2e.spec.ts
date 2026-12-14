import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A relationship field gets explicit `visible`, `formMode` and `side`; the
 * orphan without a definition and without a table is removed. With a field left
 * unmaterialized, the marker is not written.
 */
describe('migration 16: relationship endpoint flags', () => {
  it('fills the flags, removes the orphan and writes the marker', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const fields = system.collection('fields')
    const definition = new ObjectId()
    const source = new ObjectId()
    const target = new ObjectId()
    const orphan = new ObjectId()
    await system.collection('relationship-definitions').insertOne({
      _id: definition,
      source: { field: { _id: source } },
      target: { field: { _id: target } },
    })
    const rel = { relationshipId: definition }
    await fields.insertMany([
      { _id: source, type: 'RELATIONSHIP', group: null, relationship: rel },
      { _id: target, type: 'RELATIONSHIP', group: null, relationship: rel },
      { _id: orphan, type: 'RELATIONSHIP', group: null, relationship: {} },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '16-migrate-backfill-relationship-endpoint-flags',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const relationshipOf = async (_id: ObjectId): Promise<unknown> =>
      (await fields.findOne({ _id }))?.relationship
    expect(await relationshipOf(source)).toEqual({
      relationshipId: definition,
      visible: true,
      formMode: 'select',
      side: 'source',
    })
    expect(await relationshipOf(target)).toMatchObject({ side: 'target' })
    expect(await fields.findOne({ _id: orphan })).toBeNull()
    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.MIGRATION_RELATIONSHIP_ENDPOINT_FLAGS_AT).toBeInstanceOf(
      Date,
    )
  })

  it('holds the marker with a field still inside a group', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    await system.collection('settings').deleteMany({})
    await system.collection('fields').insertOne({
      type: 'RELATIONSHIP',
      group: { slug: 'itens' },
      relationship: { relationshipId: new ObjectId() },
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '16-migrate-backfill-relationship-endpoint-flags',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.MIGRATION_RELATIONSHIP_ENDPOINT_FLAGS_AT).toBeUndefined()
  })
})
