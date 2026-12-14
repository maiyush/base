import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/** An error recorded without a workspace gets the default one. */
describe('migration 42: error history into the default workspace', () => {
  it('stamps the error without a workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const errors = system.collection('error_logs')
    const { insertedId } = await errors.insertOne({ message: 'x' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '42-migrate-error-logs-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await errors.findOne({ _id: insertedId }))?.workspace).toEqual(
      workspace,
    )
  })
})
