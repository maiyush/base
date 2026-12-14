import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The row gets `status`, `draftAt` and `trashedAt` and loses the `trashed`
 * boolean; the incomplete group item (`trashed: true`) becomes a draft.
 */
describe('migration 07: row status and trash', () => {
  it('fills the status of the row and of the group items', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const { insertedId: groupField } = await system
      .collection('fields')
      .insertOne({ slug: 'itens', type: 'FIELD_GROUP' })
    await system
      .collection('tables')
      .insertOne({ slug: 'pedidos', fields: [groupField] })
    await data.collection('pedidos').insertMany([
      {
        name: 'velho',
        trashed: false,
        itens: [{ q: 1, trashed: true }, { q: 2 }],
      },
      { name: 'novo', status: 'draft', draftAt: null, trashedAt: null },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '07-migrate-row-status-trashed',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const rows = await data
      .collection('pedidos')
      .find({}, { projection: { _id: 0 } })
      .sort({ name: -1 })
      .toArray()
    expect(rows).toEqual([
      {
        name: 'velho',
        status: 'published',
        draftAt: null,
        trashedAt: null,
        itens: [
          { q: 1, trashed: true, status: 'draft', draftAt: null },
          { q: 2, status: 'published', draftAt: null },
        ],
      },
      { name: 'novo', status: 'draft', draftAt: null, trashedAt: null },
    ])
  })
})
