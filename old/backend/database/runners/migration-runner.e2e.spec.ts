import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * `dataDbOf` with a workspace without a written `dataDatabase`. The runner built the map
 * with `String(workspace.dataDatabase)`, and the missing field became the literal
 * database `"undefined"`: the migration looked for the collection there, did not find it and
 * moved on, writing the marker as if it had gone through the table.
 */
describe('migration-runner: dataDbOf without dataDatabase', () => {
  it('falls back to the installation data database instead of "undefined"', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)

    const workspace = new ObjectId()
    await system.collection('workspaces').insertOne({
      _id: workspace,
      slug: 'sem-database',
      trashed: false,
    })
    await system.collection('tables').insertOne({ slug: 'clientes', workspace })
    await data.collection('clientes').insertOne({ name: 'A', trashedAt: null })

    const result = await MigrationScriptHelper.runMigrationScript(
      '59-migrate-backfill-row-status',
      ['--force'],
    )

    expect(result.code).toBe(0)
    const row = await data.collection('clientes').findOne({ name: 'A' })
    expect(row?.status).toBe('published')
  })
})
