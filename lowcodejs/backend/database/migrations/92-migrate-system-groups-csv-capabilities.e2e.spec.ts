import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A system group (REGISTERED) that kept `VIEW_ROW`/`CREATE_ROW` but never got the
 * CSV capabilities hid the CSV menu from its members even with a `GROUP` binding.
 */
describe('migration 92: system groups CSV capabilities', () => {
  it('grants the CSV capabilities to the system groups only, and a second run changes nothing', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const viewRow = new ObjectId()
    const createRow = new ObjectId()
    await system.collection('permissions').insertMany([
      { _id: viewRow, slug: 'VIEW_ROW', name: 'Visualizar registro' },
      { _id: createRow, slug: 'CREATE_ROW', name: 'Criar registro' },
    ])

    const registered = new ObjectId()
    const custom = new ObjectId()
    await system.collection('user-groups').insertMany([
      {
        _id: registered,
        slug: 'REGISTERED',
        permissions: [viewRow, createRow],
      },
      { _id: custom, slug: 'custom', permissions: [viewRow, createRow] },
    ])

    const first = await MigrationScriptHelper.runMigrationScript(
      '92-migrate-system-groups-csv-capabilities',
      ['--force'],
    )
    expect(first.code).toBe(0)

    const permissions = system.collection('permissions')
    const exportRow = await permissions.findOne({ slug: 'EXPORT_ROW_CSV' })
    const importRow = await permissions.findOne({ slug: 'IMPORT_ROW_CSV' })
    expect(exportRow).not.toBeNull()
    expect(importRow).not.toBeNull()

    const groups = system.collection('user-groups')
    const ids = async (_id: ObjectId): Promise<string[]> => {
      const found = await groups.findOne({ _id })
      const list: unknown = found?.permissions
      if (!Array.isArray(list)) return []
      return list.map(String)
    }
    expect(await ids(registered)).toEqual(
      expect.arrayContaining([String(exportRow?._id), String(importRow?._id)]),
    )
    // A custom group may have revoked it on purpose: not given back.
    expect(await ids(custom)).toEqual([String(viewRow), String(createRow)])

    const snapshotOf = async (): Promise<string> =>
      JSON.stringify([
        (await groups.find().toArray()).map((found) => found.permissions),
        await permissions.countDocuments(),
      ])
    const snapshot = await snapshotOf()
    const second = await MigrationScriptHelper.runMigrationScript(
      '92-migrate-system-groups-csv-capabilities',
      ['--force'],
    )
    expect(second.code).toBe(0)
    expect(await snapshotOf()).toBe(snapshot)
  })
})
