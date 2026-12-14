import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** An extension without `tableSettings` gets an empty object; a configured one stays. */
describe('migration 20: extension tableSettings', () => {
  it('fills only the extension without the key', async () => {
    const { client, systemName } = Database.requireDatabase()
    const extensions = client.db(systemName).collection('extensions')
    const legacy = new ObjectId()
    const set = new ObjectId()
    await extensions.insertMany([
      { _id: legacy },
      { _id: set, tableSettings: { a: 1 } },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '20-migrate-backfill-extension-table-settings',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const settingsOf = async (_id: ObjectId): Promise<unknown> =>
      (await extensions.findOne({ _id }))?.tableSettings
    expect(await settingsOf(legacy)).toEqual({})
    expect(await settingsOf(set)).toEqual({ a: 1 })
  })
})
