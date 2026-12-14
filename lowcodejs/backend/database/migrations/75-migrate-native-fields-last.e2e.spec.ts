import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An old table with the native fields in front: the orders now have the
 * user's fields first and the native ones at the end. An order already changed by hand stays.
 */
describe('migration 75: native fields last', () => {
  it('reorders only the order with the native fields in a block in front', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const fields = await system
      .collection('fields')
      .insertMany([
        { slug: '_id', native: true },
        { slug: 'createdAt', native: true },
        { slug: 'nome' },
      ])
    const [id, createdAt, name] = Object.values(fields.insertedIds)
    const tables = system.collection('tables')
    const { insertedId } = await tables.insertOne({
      fields: [id, createdAt, name],
      fieldOrderList: [id, createdAt, name],
      fieldOrderForm: [name, id, createdAt],
      fieldOrderDetail: [id, name, createdAt],
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '75-migrate-native-fields-last',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await tables.findOne({ _id: insertedId })).toMatchObject({
      fieldOrderList: [name, id, createdAt],
      fieldOrderForm: [name, id, createdAt],
      fieldOrderDetail: [id, name, createdAt],
    })
  })
})
