import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * 38 copied the groups into the default workspace and 41 moved the extension
 * state, but the row-access `groupMatrix` kept the installation
 * ids: nobody matched, and the table with the guard vanished for everyone.
 */
describe('migration 64: row-access groupMatrix', () => {
  it('swaps the installation group for the workspace copy, by slug', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const workspace = new ObjectId()
    // The instance Setting is a singleton, and in Postgres the harness already created it
    // (`DATA_DRIVER`): a second `workspace: null` document would make the
    // migration read the harness one, without the default workspace.
    await system
      .collection('settings')
      .updateOne(
        { workspace: null },
        { $set: { MIGRATION_DEFAULT_WORKSPACE_ID: workspace } },
        { upsert: true },
      )

    const original = new ObjectId()
    const copy = new ObjectId()
    const withoutCopy = new ObjectId()
    await system.collection('user-groups').insertMany([
      { _id: original, slug: 'vendas', workspace: null },
      { _id: copy, slug: 'vendas', workspace },
      { _id: withoutCopy, slug: 'apagado', workspace: null },
    ])

    const tableId = new ObjectId().toString()
    await system.collection('extension-workspace-states').insertOne({
      workspace,
      extension: new ObjectId(),
      tableSettings: {
        [tableId]: {
          visibility: {
            values: ['PUBLICO', 'INTERNO'],
            groupMatrix: {
              PUBLICO: [String(original), String(withoutCopy)],
              INTERNO: [String(original)],
            },
          },
        },
      },
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '64-migrate-row-access-group-matrix',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const state = await system
      .collection('extension-workspace-states')
      .findOne({ workspace })
    expect(state?.tableSettings[tableId].visibility.groupMatrix).toEqual({
      PUBLICO: [String(copy), String(withoutCopy)],
      INTERNO: [String(copy)],
    })
  })
})
