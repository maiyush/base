import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/** A vault channel and entry without a workspace get the default one. */
describe('migration 47: password vault into the default workspace', () => {
  it('stamps channels and entries without a workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    const other = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const channels = system.collection('password_channels')
    const entries = system.collection('password_entries')
    const { insertedId: channel } = await channels.insertOne({ name: 'c' })
    const { insertedId: scoped } = await channels.insertOne({
      name: 'd',
      workspace: other,
    })
    const { insertedId: entry } = await entries.insertOne({ title: 'e' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '47-migrate-senhas-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await channels.findOne({ _id: channel }))?.workspace).toEqual(
      workspace,
    )
    expect((await channels.findOne({ _id: scoped }))?.workspace).toEqual(other)
    expect((await entries.findOne({ _id: entry }))?.workspace).toEqual(
      workspace,
    )
  })
})
