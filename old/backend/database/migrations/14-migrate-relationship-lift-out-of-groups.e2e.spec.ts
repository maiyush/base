import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A relationship inside a group moves up to the table root: the field leaves
 * the group and the ids of every item become a single list in the row.
 */
describe('migration 14: relationship out of the group', () => {
  it('promotes the field and merges the ids of the items', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const { insertedId: fieldId } = await system
      .collection('fields')
      .insertOne({
        slug: 'cliente',
        type: 'RELATIONSHIP',
        group: { slug: 'itens' },
      })
    const tables = system.collection('tables')
    const { insertedId: tableId } = await tables.insertOne({
      slug: 'pedidos',
      fields: [],
      groups: [{ slug: 'itens', fields: [fieldId] }],
    })
    const a = new ObjectId()
    const b = new ObjectId()
    await data.collection('pedidos').insertOne({
      itens: [
        { q: 1, cliente: [a] },
        { q: 2, cliente: [a, b] },
      ],
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '14-migrate-relationship-lift-out-of-groups',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const table = await tables.findOne({ _id: tableId })
    expect(table?.groups[0].fields).toEqual([])
    expect(table?.fields).toEqual([fieldId])
    expect(table?.fieldOrderForm).toEqual([fieldId])
    expect(
      (await system.collection('fields').findOne({ _id: fieldId }))?.group,
    ).toBeNull()
    expect(
      await data.collection('pedidos').findOne({}, { projection: { _id: 0 } }),
    ).toEqual({ itens: [{ q: 1 }, { q: 2 }], cliente: [a, b] })
  })
})
