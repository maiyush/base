import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A definition pointing to a deleted or trashed table goes away with its links,
 * and the leftover field goes to the trash and leaves its table and `_schema`.
 */
describe('migration 26: broken relationship definitions', () => {
  it('removes the broken one, quarantines the field and keeps the healthy one', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const tables = system.collection('tables')
    const fields = system.collection('fields')
    const defs = system.collection('relationship-definitions')
    const links = system.collection('relationship-links')
    const broken = new ObjectId()
    const healthy = new ObjectId()
    const field = new ObjectId()
    const { insertedId: orders } = await tables.insertOne({
      slug: 'pedidos',
      fields: [field],
      fieldOrderList: [field],
      _schema: { cliente: {}, nome: {} },
    })
    const { insertedId: lixo } = await tables.insertOne({
      slug: 'lixo',
      trashed: true,
    })
    await fields.insertOne({
      _id: field,
      slug: 'cliente',
      relationship: { relationshipId: broken },
    })
    await defs.insertMany([
      {
        _id: broken,
        source: { table: { _id: orders } },
        target: { table: { _id: lixo } },
      },
      {
        _id: healthy,
        source: { table: { _id: orders } },
        target: { table: { _id: orders } },
      },
    ])
    await links.insertOne({ relationshipId: broken })

    const result = await MigrationScriptHelper.runMigrationScript(
      '26-migrate-relationship-cleanup-broken-definitions',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await defs.findOne({ _id: broken })).toBeNull()
    expect(await defs.findOne({ _id: healthy })).not.toBeNull()
    expect(await links.countDocuments({ relationshipId: broken })).toBe(0)
    expect((await fields.findOne({ _id: field }))?.trashed).toBe(true)
    const table = await tables.findOne({ _id: orders })
    expect(table?.fields).toEqual([])
    expect(table?.fieldOrderList).toEqual([])
    expect(table?._schema).toEqual({ nome: {} })
  })
})
