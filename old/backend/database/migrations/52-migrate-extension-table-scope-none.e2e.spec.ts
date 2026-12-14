import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A never configured `all` scope becomes `none`; one with a configured table
 * becomes `specific` with those tables. An already specific scope stays.
 */
describe('migration 52: never configured table scope', () => {
  it('reclassifies all by what was configured', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const states = system.collection('extension-workspace-states')
    const catalog = system.collection('extensions')
    const empty = new ObjectId()
    const configured = new ObjectId()
    const specific = new ObjectId()
    await states.insertMany([
      { _id: empty, tableScope: { mode: 'all', tableIds: [] } },
      {
        _id: configured,
        tableScope: { mode: 'all', tableIds: ['t1'] },
        tableSettings: { t2: {} },
      },
      { _id: specific, tableScope: { mode: 'specific', tableIds: ['t9'] } },
    ])
    const { insertedId: legacy } = await catalog.insertOne({})

    const result = await MigrationScriptHelper.runMigrationScript(
      '52-migrate-extension-table-scope-none',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const scopeOf = async (
      collection: typeof states,
      _id: ObjectId,
    ): Promise<unknown> => (await collection.findOne({ _id }))?.tableScope
    expect(await scopeOf(states, empty)).toEqual({ mode: 'none', tableIds: [] })
    expect(await scopeOf(states, configured)).toEqual({
      mode: 'specific',
      tableIds: ['t1', 't2'],
    })
    expect(await scopeOf(states, specific)).toEqual({
      mode: 'specific',
      tableIds: ['t9'],
    })
    expect(await scopeOf(catalog, legacy)).toEqual({
      mode: 'none',
      tableIds: [],
    })
  })
})
