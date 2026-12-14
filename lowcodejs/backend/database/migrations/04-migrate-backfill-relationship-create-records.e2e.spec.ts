import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** A field without `allowCreateRelationshipRecords` becomes `false`; a set one stays. */
describe('migration 04: record creation in relationships', () => {
  it('fills only the field without the key', async () => {
    const { client, systemName } = Database.requireDatabase()
    const fields = client.db(systemName).collection('fields')
    const legacy = new ObjectId()
    const allowed = new ObjectId()
    await fields.insertMany([
      { _id: legacy, slug: 'a' },
      { _id: allowed, slug: 'b', allowCreateRelationshipRecords: true },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '04-migrate-backfill-relationship-create-records',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const flagOf = async (_id: ObjectId): Promise<unknown> =>
      (await fields.findOne({ _id }))?.allowCreateRelationshipRecords
    expect(await flagOf(legacy)).toBe(false)
    expect(await flagOf(allowed)).toBe(true)
  })
})
