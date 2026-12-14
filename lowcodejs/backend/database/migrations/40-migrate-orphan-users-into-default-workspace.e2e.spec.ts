import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/** An account without any link becomes a member of the default workspace with its groups. */
describe('migration 40: unlinked accounts into the default workspace', () => {
  it('links only the orphan account', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    const elsewhere = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const group = new ObjectId()
    const orphan = new ObjectId()
    const linked = new ObjectId()
    await system
      .collection('users')
      .insertMany([
        { _id: orphan, group, groups: [null, group] },
        { _id: linked },
      ])
    const members = system.collection('workspace-members')
    await members.insertOne({ workspace: elsewhere, user: linked, groups: [] })

    const result = await MigrationScriptHelper.runMigrationScript(
      '40-migrate-orphan-users-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(
      (await members.findOne({ workspace, user: orphan }))?.groups,
    ).toEqual([group])
    expect(await members.countDocuments({ user: linked })).toBe(1)
  })
})
