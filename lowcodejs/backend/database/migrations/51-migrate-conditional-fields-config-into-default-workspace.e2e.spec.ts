import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/**
 * A conditional-fields config without a workspace gets the default one, and the global
 * per-table uniqueness is dropped. Without the collection, nothing to do.
 */
describe('migration 51: conditional-fields config into the default workspace', () => {
  it('without the collection, only writes the marker', async () => {
    const result = await MigrationScriptHelper.runMigrationScript(
      '51-migrate-conditional-fields-config-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)
  })

  it('stamps the config and drops the old index', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    await system
      .collection('settings')
      .updateOne(
        { workspace: null },
        { $set: { [DEFAULT_WORKSPACE_ID_FIELD]: workspace } },
        { upsert: true },
      )
    const configs = system.collection('conditional_fields_configs')
    await configs.createIndex({ tableId: 1 }, { unique: true })
    const { insertedId } = await configs.insertOne({ tableId: 't' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '51-migrate-conditional-fields-config-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await configs.findOne({ _id: insertedId }))?.workspace).toEqual(
      workspace,
    )
    expect(await configs.indexExists('tableId_1')).toBe(false)
  })
})
