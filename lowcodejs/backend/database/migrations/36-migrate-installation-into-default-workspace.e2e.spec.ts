import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/**
 * An installation with users becomes the default workspace: system name as slug,
 * owner the oldest Master, every user a member with their groups, and the id
 * written to the Setting. Without users, the workspace is born in the Setup Wizard.
 */
describe('migration 36: installation into the default workspace', () => {
  it('without users it does not create a workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const result = await MigrationScriptHelper.runMigrationScript(
      '36-migrate-installation-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)
    expect(await system.collection('workspaces').countDocuments()).toBe(0)
  })

  it('creates the workspace and links the users', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    // The singleton already exists: the previous test's run wrote the marker on it.
    await system
      .collection('settings')
      .updateOne(
        { workspace: null },
        { $set: { SYSTEM_NAME: ' Prefeitura São João ' } },
        { upsert: true },
      )
    const { insertedId: masterGroup } = await system
      .collection('user-groups')
      .insertOne({ slug: 'MASTER', workspace: null })
    const extra = new ObjectId()
    const first = new ObjectId()
    const master = new ObjectId()
    await system.collection('users').insertMany([
      { _id: first, createdAt: new Date('2020-01-01') },
      {
        _id: master,
        group: masterGroup,
        groups: [masterGroup, extra],
        createdAt: new Date('2021-01-01'),
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '36-migrate-installation-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const workspace = await system.collection('workspaces').findOne({})
    expect(workspace).toMatchObject({
      name: 'Prefeitura São João',
      slug: 'prefeitura-sao-joao',
      isDefault: true,
      owner: master,
    })
    const members = await system
      .collection('workspace-members')
      .find({ workspace: workspace?._id }, { projection: { _id: 0 } })
      .sort({ user: 1 })
      .toArray()
    expect(members.map((member) => [member.user, member.groups])).toEqual([
      [first, []],
      [master, [masterGroup, extra]],
    ])
    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.[DEFAULT_WORKSPACE_ID_FIELD]).toEqual(workspace?._id)
  })
})
