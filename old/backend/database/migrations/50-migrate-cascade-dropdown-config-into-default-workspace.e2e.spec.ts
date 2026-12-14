import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/**
 * A cascade-dropdown config without a workspace gets the default one, and the global
 * unique key (table + field, no workspace) is dropped.
 */
describe('migration 50: cascade-dropdown config into the default workspace', () => {
  it('stamps the config and drops the old index', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const configs = system.collection('cascade_dropdown_field_configs')
    await configs.createIndex(
      { targetTableSlug: 1, targetFieldId: 1 },
      { unique: true },
    )
    const { insertedId } = await configs.insertOne({ targetTableSlug: 'a' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '50-migrate-cascade-dropdown-config-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await configs.findOne({ _id: insertedId }))?.workspace).toEqual(
      workspace,
    )
    expect(await configs.indexExists('targetTableSlug_1_targetFieldId_1')).toBe(
      false,
    )
  })
})
