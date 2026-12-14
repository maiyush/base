import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** After 09/10, the old fields are removed only from those that already have `permissions`. */
describe('migration 12: cleanup of the legacy permission fields', () => {
  it('removes visibility and showIn only from the migrated document', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const tables = system.collection('tables')
    const fields = system.collection('fields')
    const migrated = new ObjectId()
    const pending = new ObjectId()
    await tables.insertMany([
      {
        _id: migrated,
        permissions: {},
        visibility: 'OPEN',
        collaboration: 'x',
        administrators: [],
      },
      { _id: pending, visibility: 'OPEN' },
    ])
    await fields.insertMany([
      { _id: migrated, permissions: {}, showInList: true, showInForm: true },
      { _id: pending, showInList: true },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '12-migrate-drop-legacy-permission-fields',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const projection = { projection: { _id: 0 } }
    expect(await tables.findOne({ _id: migrated }, projection)).toEqual({
      permissions: {},
    })
    expect(await tables.findOne({ _id: pending }, projection)).toEqual({
      visibility: 'OPEN',
    })
    expect(await fields.findOne({ _id: migrated }, projection)).toEqual({
      permissions: {},
    })
    expect(await fields.findOne({ _id: pending }, projection)).toEqual({
      showInList: true,
    })
  })
})
