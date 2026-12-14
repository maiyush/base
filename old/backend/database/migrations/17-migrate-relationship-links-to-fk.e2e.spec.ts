import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * 1:1 and 1:N leave the pivot: the non-multiple side keeps the FK in the row
 * and its `_schema` gets the single path. N:N stays in the pivot.
 */
describe('migration 17: links to FK', () => {
  it('writes the FK on the owner, deletes the links and keeps the N:N', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const single = new ObjectId()
    const mirror = new ObjectId()
    const manyA = new ObjectId()
    const manyB = new ObjectId()
    await system.collection('fields').insertMany([
      { _id: single, multiple: false },
      { _id: mirror, multiple: true },
      { _id: manyA, multiple: true },
      { _id: manyB, multiple: true },
    ])
    const tables = system.collection('tables')
    const { insertedId: orders } = await tables.insertOne({ slug: 'pedidos' })
    const customers = new ObjectId()
    const oneToMany = new ObjectId()
    const manyToMany = new ObjectId()
    const endpoint = (
      table: ObjectId,
      slug: string,
      field: ObjectId,
    ): Record<string, unknown> => ({
      table: { _id: table, slug },
      field: { _id: field, slug: `${slug}-campo` },
    })
    await system.collection('relationship-definitions').insertMany([
      {
        _id: oneToMany,
        source: endpoint(orders, 'pedidos', single),
        target: endpoint(customers, 'clientes', mirror),
      },
      {
        _id: manyToMany,
        source: endpoint(orders, 'pedidos', manyA),
        target: endpoint(customers, 'clientes', manyB),
      },
    ])
    const { insertedId: row } = await data
      .collection('pedidos')
      .insertOne({ n: 1 })
    const customer = new ObjectId()
    const links = system.collection('relationship-links')
    await links.insertMany([
      { relationshipId: oneToMany, sourceId: row, targetId: customer },
      { relationshipId: manyToMany, sourceId: row, targetId: customer },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '17-migrate-relationship-links-to-fk',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(
      await data
        .collection('pedidos')
        .findOne({ _id: row }, { projection: { _id: 0 } }),
    ).toEqual({ n: 1, 'pedidos-campo': customer })
    expect(await links.countDocuments({ relationshipId: oneToMany })).toBe(0)
    expect(await links.countDocuments({ relationshipId: manyToMany })).toBe(1)
    expect(
      (await tables.findOne({ _id: orders }))?._schema['pedidos-campo'],
    ).toEqual({ type: 'ObjectId', required: false, ref: String(customers) })
  })
})
