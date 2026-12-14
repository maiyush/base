import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/** An import job without a workspace gets the default one. */
describe('migration 49: import jobs into the default workspace', () => {
  it('stamps the job without a workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const jobs = system.collection('import-jobs')
    const { insertedId } = await jobs.insertOne({ status: 'done' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '49-migrate-import-jobs-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await jobs.findOne({ _id: insertedId }))?.workspace).toEqual(
      workspace,
    )
  })
})
