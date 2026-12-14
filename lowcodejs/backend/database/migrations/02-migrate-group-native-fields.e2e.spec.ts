import { FIELD_GROUP_NATIVE_LIST, FIELD_NATIVE_LIST } from '@lowcodejs/shared'
import type { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A table and a group without the native fields get the missing ones, at the
 * root and in each group; run again, it does not duplicate (idempotent by slug).
 */
describe('migration 02: native fields in the table and in the groups', () => {
  it('creates the missing native fields only once', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const tables = system.collection('tables')
    const { insertedId } = await tables.insertOne({
      slug: 'pedidos',
      fields: [],
      groups: [{ slug: 'itens', fields: [] }],
    })

    const slugsOf = async (ids: Array<ObjectId>): Promise<Array<string>> => {
      const found = await system
        .collection('fields')
        .find({ _id: { $in: ids } })
        .toArray()
      return found.map((field) => String(field.slug)).sort()
    }

    for (let round = 0; round < 2; round++) {
      const result = await MigrationScriptHelper.runMigrationScript(
        '02-migrate-group-native-fields',
        ['--force'],
      )
      expect(result.code).toBe(0)
    }

    const table = await tables.findOne({ _id: insertedId })
    expect(await slugsOf(table?.fields)).toEqual(
      FIELD_NATIVE_LIST.map((native) => native.slug).sort(),
    )
    expect(table?.fieldOrderList).toEqual(table?.fields)
    expect(await slugsOf(table?.groups[0].fields)).toEqual(
      FIELD_GROUP_NATIVE_LIST.map((native) => native.slug).sort(),
    )
  })
})
