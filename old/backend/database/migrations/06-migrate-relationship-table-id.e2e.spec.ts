import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** A relationship with only the table slug gets the table's `_id` by slug. */
describe('migration 06: table id in the relationship', () => {
  it('fills the id by slug and skips the table that does not exist', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const { insertedId: tableId } = await system
      .collection('tables')
      .insertOne({ slug: 'clientes' })
    const fields = system.collection('fields')
    const known = new ObjectId()
    const unknown = new ObjectId()
    await fields.insertMany([
      {
        _id: known,
        type: 'RELATIONSHIP',
        relationship: { table: { slug: 'clientes' } },
      },
      {
        _id: unknown,
        type: 'RELATIONSHIP',
        relationship: { table: { _id: null, slug: 'sumiu' } },
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '06-migrate-relationship-table-id',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const tableOf = async (_id: ObjectId): Promise<unknown> =>
      (await fields.findOne({ _id }))?.relationship.table
    expect(await tableOf(known)).toEqual({ slug: 'clientes', _id: tableId })
    expect(await tableOf(unknown)).toEqual({ _id: null, slug: 'sumiu' })
  })
})
