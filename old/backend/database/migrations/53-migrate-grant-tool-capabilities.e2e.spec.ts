import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

const TOOL_CAPABILITIES = [
  'USE_CLONE_TABLE',
  'USE_TABLE_IMPORT_EXPORT',
  'USE_TEST_DATA_GENERATOR',
  'USE_INSTALLATION_IMPORT',
]

/**
 * MANAGE_TOOLS became one capability per tool: 53 creates the four and
 * grants them to whoever had MANAGE_TOOLS. Without MANAGE_TOOLS seeded, it holds the
 * marker.
 */
describe('migration 53: per-tool capabilities', () => {
  it('without MANAGE_TOOLS it does not grant and holds the marker', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const result = await MigrationScriptHelper.runMigrationScript(
      '53-migrate-grant-tool-capabilities',
    )
    expect(result.code).toBe(0)

    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.MIGRATION_GRANT_TOOL_CAPABILITIES_AT).toBeUndefined()
    expect(await system.collection('permissions').countDocuments()).toBe(0)
  })

  it('creates the capabilities and grants them to whoever had MANAGE_TOOLS', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const permissions = system.collection('permissions')
    const { insertedId: source } = await permissions.insertOne({
      slug: 'MANAGE_TOOLS',
    })
    const groups = system.collection('user-groups')
    const holder = new ObjectId()
    const other = new ObjectId()
    await groups.insertMany([
      { _id: holder, permissions: [source] },
      { _id: other, permissions: [] },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '53-migrate-grant-tool-capabilities',
    )
    expect(result.code).toBe(0)

    const created = await permissions
      .find({ slug: { $in: TOOL_CAPABILITIES } })
      .toArray()
    expect(created.map((permission) => permission.slug).sort()).toEqual(
      [...TOOL_CAPABILITIES].sort(),
    )
    const granted = (await groups.findOne({ _id: holder }))?.permissions
    expect(granted).toHaveLength(1 + TOOL_CAPABILITIES.length)
    expect((await groups.findOne({ _id: other }))?.permissions).toEqual([])
  })
})
