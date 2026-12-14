import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A 1:N left with links in the pivot: the FK goes back to the row of the
 * non-multiple side (here the target), without overwriting an existing one, and
 * the links are removed.
 */
describe('migration 27: owner FK repair', () => {
  it('restores the missing FK and deletes the links', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const many = new ObjectId()
    const single = new ObjectId()
    await system.collection('fields').insertMany([
      { _id: many, multiple: true },
      { _id: single, multiple: false },
    ])
    const definition = new ObjectId()
    await system.collection('relationship-definitions').insertOne({
      _id: definition,
      source: {
        table: { _id: new ObjectId(), slug: 'clientes' },
        field: { _id: many, slug: 'pedidos' },
      },
      target: {
        table: { _id: new ObjectId(), slug: 'pedidos' },
        field: { _id: single, slug: 'cliente' },
      },
    })
    const customer = new ObjectId()
    const other = new ObjectId()
    const orders = data.collection('pedidos')
    const empty = new ObjectId()
    const filled = new ObjectId()
    await orders.insertMany([
      { _id: empty, n: 1 },
      { _id: filled, n: 2, cliente: other },
    ])
    const links = system.collection('relationship-links')
    await links.insertMany([
      { relationshipId: definition, sourceId: customer, targetId: empty },
      { relationshipId: definition, sourceId: customer, targetId: filled },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '27-migrate-repair-owns-fk',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const fkOf = async (_id: ObjectId): Promise<unknown> =>
      (await orders.findOne({ _id }))?.cliente
    expect(await fkOf(empty)).toEqual(customer)
    expect(await fkOf(filled)).toEqual(other)
    expect(await links.countDocuments({ relationshipId: definition })).toBe(0)
  })
})
