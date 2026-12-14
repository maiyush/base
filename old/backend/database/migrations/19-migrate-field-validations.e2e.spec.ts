import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** A field older than validations gets the empty list; one that already had it stays. */
describe('migration 19: field validations', () => {
  it('sets validations to [] only where the key is missing', async () => {
    const { client, systemName } = Database.requireDatabase()
    const fields = client.db(systemName).collection('fields')
    const missing = new ObjectId()
    const kept = new ObjectId()
    const rule = { kind: 'MIN_LENGTH', value: 3 }
    await fields.insertMany([
      { _id: missing, slug: 'sem' },
      { _id: kept, slug: 'com', validations: [rule] },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '19-migrate-field-validations',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await fields.findOne({ _id: missing }))?.validations).toEqual([])
    expect((await fields.findOne({ _id: kept }))?.validations).toEqual([rule])
  })
})
