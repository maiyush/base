import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The password vault became a capability: 55 creates USE_PASSWORD_VAULT and grants it
 * to the groups of whoever already owned or was a member of some channel.
 */
describe('migration 55: password vault capability', () => {
  it('grants it to the groups of whoever has a channel', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const groups = system.collection('user-groups')
    const ownerGroup = new ObjectId()
    const memberGroup = new ObjectId()
    const outsider = new ObjectId()
    await groups.insertMany([
      { _id: ownerGroup, permissions: [] },
      { _id: memberGroup, permissions: [] },
      { _id: outsider, permissions: [] },
    ])
    const owner = new ObjectId()
    const member = new ObjectId()
    await system
      .collection('users')
      .insertMany([
        { _id: owner, group: ownerGroup },
        { _id: member, groups: [memberGroup] },
        { group: outsider },
      ])
    await system
      .collection('password_channels')
      .insertOne({ owner, members: [member] })

    const result = await MigrationScriptHelper.runMigrationScript(
      '55-migrate-grant-password-vault',
    )
    expect(result.code).toBe(0)

    const capability = await system
      .collection('permissions')
      .findOne({ slug: 'USE_PASSWORD_VAULT' })
    expect(capability?.name).toEqual(expect.any(String))
    const permissionsOf = async (_id: ObjectId): Promise<unknown> =>
      (await groups.findOne({ _id }))?.permissions
    expect(await permissionsOf(ownerGroup)).toEqual([capability?._id])
    expect(await permissionsOf(memberGroup)).toEqual([capability?._id])
    expect(await permissionsOf(outsider)).toEqual([])
  })
})
