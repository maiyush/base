import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * "Baixar CSV" and "Enviar CSV" became actions of their own: without the copy,
 * every non-owner would lose the CSV buttons the day this ships.
 */
describe('migration 90: table CSV permissions', () => {
  it('copies the bindings and grants the new capabilities, and a second run changes nothing', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const viewRow = new ObjectId()
    const createRow = new ObjectId()
    const other = new ObjectId()
    await system.collection('permissions').insertMany([
      { _id: viewRow, slug: 'VIEW_ROW', name: 'Visualizar registro' },
      { _id: createRow, slug: 'CREATE_ROW', name: 'Criar registro' },
      { _id: other, slug: 'VIEW_TABLE', name: 'Visualizar tabela' },
    ])

    const viewer = new ObjectId()
    const writer = new ObjectId()
    const outsider = new ObjectId()
    await system.collection('user-groups').insertMany([
      { _id: viewer, slug: 'viewer', permissions: [viewRow] },
      { _id: writer, slug: 'writer', permissions: [viewRow, createRow] },
      { _id: outsider, slug: 'outsider', permissions: [other] },
    ])

    const group = new ObjectId().toString()
    const withBindings = new ObjectId()
    const alreadyMigrated = new ObjectId()
    const noPermissions = new ObjectId()
    await system.collection('tables').insertMany([
      {
        _id: withBindings,
        permissions: {
          VIEW_ROW: { kind: 'GROUP', group },
          CREATE_ROW: { kind: 'NOBODY', group: null },
        },
      },
      {
        _id: alreadyMigrated,
        permissions: {
          VIEW_ROW: { kind: 'PUBLIC', group: null },
          EXPORT_ROW_CSV: { kind: 'NOBODY', group: null },
        },
      },
      { _id: noPermissions, permissions: null },
    ])

    const first = await MigrationScriptHelper.runMigrationScript(
      '90-migrate-table-csv-permissions',
      ['--force'],
    )
    expect(first.code).toBe(0)

    const tables = system.collection('tables')
    const migrated = await tables.findOne({ _id: withBindings })
    expect(migrated?.permissions.EXPORT_ROW_CSV).toEqual({
      kind: 'GROUP',
      group,
    })
    expect(migrated?.permissions.IMPORT_ROW_CSV).toEqual({
      kind: 'NOBODY',
      group: null,
    })
    // A binding the owner already chose is never overwritten.
    const kept = await tables.findOne({ _id: alreadyMigrated })
    expect(kept?.permissions.EXPORT_ROW_CSV).toEqual({
      kind: 'NOBODY',
      group: null,
    })
    expect(kept?.permissions.IMPORT_ROW_CSV).toBeUndefined()
    const untouched = await tables.findOne({ _id: noPermissions })
    expect(untouched?.permissions).toBeNull()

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
    expect(await ids(viewer)).toEqual(
      expect.arrayContaining([String(exportRow?._id)]),
    )
    expect(await ids(viewer)).not.toContain(String(importRow?._id))
    expect(await ids(writer)).toEqual(
      expect.arrayContaining([String(exportRow?._id), String(importRow?._id)]),
    )
    expect(await ids(outsider)).toEqual([String(other)])

    // `updatedAt` moves on every run; what must not move is the data.
    const snapshotOf = async (): Promise<string> =>
      JSON.stringify([
        await tables.find().toArray(),
        (await groups.find().toArray()).map((found) => found.permissions),
        await permissions.countDocuments(),
      ])
    const snapshot = await snapshotOf()
    const second = await MigrationScriptHelper.runMigrationScript(
      '90-migrate-table-csv-permissions',
      ['--force'],
    )
    expect(second.code).toBe(0)
    expect(await snapshotOf()).toBe(snapshot)
  })
})
