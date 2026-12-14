import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The old `visibility` becomes the per-action `permissions` matrix, and owner
 * and administrators become `members`. An already migrated table stays.
 */
describe('migration 09: table permissions', () => {
  it('translates the visibility and the administrators', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const { insertedId: registered } = await system
      .collection('user-groups')
      .insertOne({ slug: 'REGISTERED' })
    const owner = new ObjectId()
    const admin = new ObjectId()
    const tables = system.collection('tables')
    const open = new ObjectId()
    const done = new ObjectId()
    await tables.insertMany([
      {
        _id: open,
        visibility: 'PUBLIC',
        owner,
        administrators: [owner, admin],
      },
      { _id: done, permissions: { VIEW_TABLE: 'x' } },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '09-migrate-table-permissions',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const migrated = await tables.findOne({ _id: open })
    const PUBLIC = { kind: 'PUBLIC', group: null }
    const NOBODY = { kind: 'NOBODY', group: null }
    expect(migrated?.permissions.VIEW_TABLE).toEqual(PUBLIC)
    expect(migrated?.permissions.VIEW_ROW).toEqual(PUBLIC)
    expect(migrated?.permissions.CREATE_ROW).toEqual({
      kind: 'GROUP',
      group: registered,
    })
    expect(migrated?.permissions.REMOVE_ROW).toEqual(NOBODY)
    expect(migrated?.members).toEqual([
      { user: owner, profile: 'OWNER' },
      { user: admin, profile: 'ADMIN' },
    ])
    expect((await tables.findOne({ _id: done }))?.permissions).toEqual({
      VIEW_TABLE: 'x',
    })
  })
})
