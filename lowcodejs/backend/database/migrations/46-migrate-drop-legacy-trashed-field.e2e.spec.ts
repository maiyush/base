import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The legacy native field `type: TRASHED` leaves `fields`, the table, the
 * orders, the groups and the `_schema` of each one.
 */
describe('migration 46: legacy trashed native field', () => {
  it('deletes the field and every reference', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const fields = system.collection('fields')
    const legacy = new ObjectId()
    const inGroup = new ObjectId()
    const kept = new ObjectId()
    await fields.insertMany([
      { _id: legacy, slug: 'trashed', type: 'TRASHED' },
      { _id: inGroup, slug: 'trashed', type: 'TRASHED' },
      { _id: kept, slug: 'nome', type: 'TEXT_SHORT' },
    ])
    const tables = system.collection('tables')
    const { insertedId } = await tables.insertOne({
      fields: [kept, legacy],
      fieldOrderList: [legacy, kept],
      _schema: { nome: {}, trashed: {} },
      groups: [{ slug: 'itens', fields: [inGroup], _schema: { trashed: {} } }],
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '46-migrate-drop-legacy-trashed-field',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await fields.countDocuments({ type: 'TRASHED' })).toBe(0)
    expect(await tables.findOne({ _id: insertedId })).toMatchObject({
      fields: [kept],
      fieldOrderList: [kept],
      _schema: { nome: {} },
      groups: [{ slug: 'itens', fields: [], _schema: {} }],
    })
  })
})
