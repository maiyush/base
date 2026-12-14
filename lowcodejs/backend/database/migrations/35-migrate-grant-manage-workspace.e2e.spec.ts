import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** The installation's Master group gets MANAGE_WORKSPACE; the workspace one does not. */
describe('migration 35: MANAGE_WORKSPACE in the Master group', () => {
  it('grants it only to the installation Master', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const { insertedId: permission } = await system
      .collection('permissions')
      .insertOne({ slug: 'MANAGE_WORKSPACE' })
    const groups = system.collection('user-groups')
    const installation = new ObjectId()
    const workspace = new ObjectId()
    await groups.insertMany([
      { _id: installation, slug: 'MASTER', workspace: null, permissions: [] },
      {
        _id: workspace,
        slug: 'MASTER',
        workspace: new ObjectId(),
        permissions: [],
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '35-migrate-grant-manage-workspace',
    )
    expect(result.code).toBe(0)

    const permissionsOf = async (_id: ObjectId): Promise<unknown> =>
      (await groups.findOne({ _id }))?.permissions
    expect(await permissionsOf(installation)).toEqual([permission])
    expect(await permissionsOf(workspace)).toEqual([])
  })
})
