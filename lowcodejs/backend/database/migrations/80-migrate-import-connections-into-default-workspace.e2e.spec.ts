import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * F7-09: the import connection becomes scoped by workspace. 80
 * takes the old connections, without a workspace, to the default workspace.
 */
describe('migration 80: import connections into the default workspace', () => {
  it('stamps only the connection without a workspace', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const connections = system.collection('import-connections')

    const defaultWorkspace = new ObjectId()
    // Singleton: in Postgres the harness already created the instance Setting.
    await system
      .collection('settings')
      .updateOne(
        { workspace: null },
        { $set: { MIGRATION_DEFAULT_WORKSPACE_ID: defaultWorkspace } },
        { upsert: true },
      )

    const otherWorkspace = new ObjectId()
    const legacy = new ObjectId()
    const missingField = new ObjectId()
    const stamped = new ObjectId()
    await connections.insertMany([
      { _id: legacy, name: 'Antiga', workspace: null },
      { _id: missingField, name: 'Sem campo' },
      { _id: stamped, name: 'Outro ambiente', workspace: otherWorkspace },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '80-migrate-import-connections-into-default-workspace',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const workspaceOf = async (_id: ObjectId): Promise<string> =>
      String((await connections.findOne({ _id }))?.workspace)

    expect(await workspaceOf(legacy)).toBe(String(defaultWorkspace))
    expect(await workspaceOf(missingField)).toBe(String(defaultWorkspace))
    expect(await workspaceOf(stamped)).toBe(String(otherWorkspace))
  })
})
