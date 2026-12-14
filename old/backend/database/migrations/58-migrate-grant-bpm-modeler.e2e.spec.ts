import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** Whoever cloned tables (USE_CLONE_TABLE) gets USE_BPM_MODELER. */
describe('migration 58: BPM Modeler capability', () => {
  it('grants it to whoever had USE_CLONE_TABLE', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const permissions = system.collection('permissions')
    const { insertedId: source } = await permissions.insertOne({
      slug: 'USE_CLONE_TABLE',
    })
    const groups = system.collection('user-groups')
    const holder = new ObjectId()
    const other = new ObjectId()
    await groups.insertMany([
      { _id: holder, permissions: [source] },
      { _id: other, permissions: [] },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '58-migrate-grant-bpm-modeler',
    )
    expect(result.code).toBe(0)

    const capability = await permissions.findOne({ slug: 'USE_BPM_MODELER' })
    expect((await groups.findOne({ _id: holder }))?.permissions).toEqual([
      source,
      capability?._id,
    ])
    expect((await groups.findOne({ _id: other }))?.permissions).toEqual([])
  })
})
