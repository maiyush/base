import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { DEFAULT_WORKSPACE_ID_FIELD } from './_shared.default-workspace'

/** A document without a workspace in the scoped collections gets the default one. */
describe('migration 37: default workspace scope', () => {
  it('stamps only what has no workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const workspace = new ObjectId()
    const other = new ObjectId()
    await MigrationScriptHelper.installationSetting({
      workspace: null,
      [DEFAULT_WORKSPACE_ID_FIELD]: workspace,
    })
    const tables = system.collection('tables')
    const loose = new ObjectId()
    const scoped = new ObjectId()
    await tables.insertMany([
      { _id: loose, slug: 'a' },
      { _id: scoped, slug: 'b', workspace: other },
    ])
    const { insertedId: menu } = await system
      .collection('menus')
      .insertOne({ workspace: null })

    const result = await MigrationScriptHelper.runMigrationScript(
      '37-migrate-default-workspace-scope',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await tables.findOne({ _id: loose }))?.workspace).toEqual(workspace)
    expect((await tables.findOne({ _id: scoped }))?.workspace).toEqual(other)
    expect(
      (await system.collection('menus').findOne({ _id: menu }))?.workspace,
    ).toEqual(workspace)
  })
})
