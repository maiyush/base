import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * 55 granted `USE_PASSWORD_VAULT` to the installation groups, and inside a
 * workspace the capability comes from the membership groups: whoever had a channel lost
 * the vault in their own workspace.
 */
describe('migration 65: password vault in the workspace groups', () => {
  it('grants it to the membership group of whoever has a channel in the workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const capability = new ObjectId()
    await system
      .collection('permissions')
      .insertOne({ _id: capability, slug: 'USE_PASSWORD_VAULT' })

    const workspace = new ObjectId()
    const owner = new ObjectId()
    const stranger = new ObjectId()
    const ownerGroup = new ObjectId()
    const strangerGroup = new ObjectId()
    await system.collection('user-groups').insertMany([
      { _id: ownerGroup, slug: 'equipe', workspace, permissions: [] },
      { _id: strangerGroup, slug: 'outros', workspace, permissions: [] },
    ])
    await system.collection('workspace-members').insertMany([
      { workspace, user: owner, groups: [ownerGroup] },
      { workspace, user: stranger, groups: [strangerGroup] },
    ])
    await system
      .collection('password_channels')
      .insertOne({ workspace, owner, members: [] })

    const result = await MigrationScriptHelper.runMigrationScript(
      '65-migrate-password-vault-workspace-groups',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const team = await system
      .collection('user-groups')
      .findOne({ _id: ownerGroup })
    const others = await system
      .collection('user-groups')
      .findOne({ _id: strangerGroup })
    expect(team?.permissions.map(String)).toEqual([String(capability)])
    expect(others?.permissions).toEqual([])
  })
})
