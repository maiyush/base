import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An extension scope that cited a deleted table: the id leaves `tableIds` and its
 * setting leaves `tableSettings`; the live table stays.
 */
describe('migration 74: extension scope without a deleted table', () => {
  it('removes the deleted table from the scope and the settings', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const { insertedId: alive } = await system
      .collection('tables')
      .insertOne({ slug: 'viva' })
    const gone = String(new ObjectId())
    const states = system.collection('extension-workspace-states')
    const { insertedId } = await states.insertOne({
      tableScope: { mode: 'specific', tableIds: [String(alive), gone] },
      tableSettings: { [String(alive)]: { a: 1 }, [gone]: { b: 2 } },
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '74-migrate-extension-scope-removed-tables',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(
      await states.findOne({ _id: insertedId }, { projection: { _id: 0 } }),
    ).toEqual({
      tableScope: { mode: 'specific', tableIds: [String(alive)] },
      tableSettings: { [String(alive)]: { a: 1 } },
    })
  })
})
