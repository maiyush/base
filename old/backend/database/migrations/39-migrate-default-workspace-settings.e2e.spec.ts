import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/**
 * The installation Setting gets a sibling for the default workspace with the domain
 * part; marker, setup and storage migration stay only on the instance.
 */
describe('migration 39: default workspace settings', () => {
  it('copies only the domain part', async () => {
    const { client, systemName } = Database.requireDatabase()
    const settings = client.db(systemName).collection('settings')
    const workspace = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
      SYSTEM_NAME: 'Prefeitura',
      SETUP_DONE: true,
      STORAGE_MIGRATION_STATUS: 'idle',
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '39-migrate-default-workspace-settings',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const domain = await settings.findOne(
      { workspace },
      { projection: { _id: 0, createdAt: 0, updatedAt: 0 } },
    )
    expect(domain).toEqual({ workspace, SYSTEM_NAME: 'Prefeitura' })
  })
})
