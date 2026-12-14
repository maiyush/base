import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An account that pointed to a workspace group goes back to the installation group
 * with the same slug (the workspace link is preserved); a Master of a workspace that
 * is not the default becomes REGISTERED on the account. A membership with an
 * installation group moves to the workspace's copy.
 */
describe('migration 45: account groups back to the installation', () => {
  it('repoints the account, demotes the privilege and remaps the link', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const standard = new ObjectId()
    const other = new ObjectId()
    await system.collection('workspaces').insertMany([
      { _id: standard, isDefault: true, trashed: false },
      { _id: other, isDefault: false, trashed: false },
    ])
    const [iR, iM, dR, dM, oM] = [
      new ObjectId(),
      new ObjectId(),
      new ObjectId(),
      new ObjectId(),
      new ObjectId(),
    ]
    await system.collection('user-groups').insertMany([
      { _id: iR, slug: 'REGISTERED', workspace: null },
      { _id: iM, slug: 'MASTER', workspace: null },
      { _id: dR, slug: 'REGISTERED', workspace: standard },
      { _id: dM, slug: 'MASTER', workspace: standard },
      { _id: oM, slug: 'MASTER', workspace: other },
    ])
    const users = system.collection('users')
    const member = new ObjectId()
    const promoted = new ObjectId()
    await users.insertMany([
      { _id: member, group: dR, groups: [dR] },
      { _id: promoted, group: null, groups: [oM] },
    ])
    const members = system.collection('workspace-members')
    const { insertedId: legacy } = await members.insertOne({
      workspace: standard,
      user: new ObjectId(),
      groups: [iM],
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '45-migrate-repair-instance-group-refs',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await users.findOne({ _id: member })).toMatchObject({
      group: iR,
      groups: [iR],
    })
    expect((await users.findOne({ _id: promoted }))?.groups).toEqual([iR])
    expect(
      (await members.findOne({ workspace: standard, user: member }))?.groups,
    ).toEqual([dR])
    expect(
      (await members.findOne({ workspace: other, user: promoted }))?.groups,
    ).toEqual([oM])
    expect((await members.findOne({ _id: legacy }))?.groups).toEqual([dM])
  })
})
