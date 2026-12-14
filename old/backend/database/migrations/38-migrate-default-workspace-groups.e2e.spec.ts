import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/**
 * The installation groups get a copy in the default workspace, and everything in the
 * workspace that pointed to them (table permissions, menu, `encompasses`,
 * membership) now points to the copy.
 */
describe('migration 38: default workspace groups', () => {
  it('copies the groups and remaps the references', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const groups = system.collection('user-groups')
    const registered = new ObjectId()
    const master = new ObjectId()
    await groups.insertMany([
      {
        _id: registered,
        name: 'Registered',
        slug: 'REGISTERED',
        workspace: null,
      },
      {
        _id: master,
        name: 'Master',
        slug: 'MASTER',
        workspace: null,
        encompasses: [registered],
      },
    ])
    const { insertedId: table } = await system.collection('tables').insertOne({
      workspace,
      permissions: { VIEW_ROW: { kind: 'GROUP', group: registered } },
    })
    const { insertedId: menu } = await system
      .collection('menus')
      .insertOne({ workspace, visibility: { kind: 'GROUP', group: master } })
    const { insertedId: member } = await system
      .collection('workspace-members')
      .insertOne({ workspace, groups: [master] })

    const result = await MigrationScriptHelper.runMigrationScript(
      '38-migrate-default-workspace-groups',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const copyOf = async (slug: string): Promise<ObjectId | undefined> =>
      (await groups.findOne({ workspace, slug }))?._id
    const registeredCopy = await copyOf('REGISTERED')
    const masterCopy = await copyOf('MASTER')
    expect(registeredCopy).toBeInstanceOf(ObjectId)
    expect((await groups.findOne({ _id: masterCopy }))?.encompasses).toEqual([
      registeredCopy,
    ])
    expect(
      (await system.collection('tables').findOne({ _id: table }))?.permissions,
    ).toEqual({ VIEW_ROW: { kind: 'GROUP', group: registeredCopy } })
    expect(
      (await system.collection('menus').findOne({ _id: menu }))?.visibility,
    ).toEqual({ kind: 'GROUP', group: masterCopy })
    expect(
      (await system.collection('workspace-members').findOne({ _id: member }))
        ?.groups,
    ).toEqual([masterCopy])
  })
})
