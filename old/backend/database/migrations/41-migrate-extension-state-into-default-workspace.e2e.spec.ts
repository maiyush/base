import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/**
 * The extension state (enabled, scope, settings) moves from the catalog to the
 * default workspace; the catalog goes back to factory (only core enabled).
 */
describe('migration 41: extension state per workspace', () => {
  it('moves the state and resets the catalog', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const extensions = system.collection('extensions')
    const plugin = new ObjectId()
    const scope = { mode: 'some', tableIds: ['t1'] }
    await extensions.insertOne({
      _id: plugin,
      pkg: 'plugins',
      enabled: true,
      tableScope: scope,
      tableSettings: { t1: { a: 1 } },
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '41-migrate-extension-state-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const state = await system
      .collection('extension-workspace-states')
      .findOne({ workspace, extension: plugin })
    expect(state).toMatchObject({
      enabled: true,
      tableScope: scope,
      tableSettings: { t1: { a: 1 } },
    })
    expect(await extensions.findOne({ _id: plugin })).toMatchObject({
      enabled: false,
      tableScope: { mode: 'all', tableIds: [] },
      tableSettings: {},
    })
  })
})
