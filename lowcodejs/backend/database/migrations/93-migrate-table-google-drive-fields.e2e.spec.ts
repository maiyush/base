import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

const EMPTY = {
  name: null,
  mimeType: null,
  owner: null,
  modifiedTime: null,
  link: null,
  thumbnail: null,
}

/**
 * A table written before the Drive integration has no `googleDriveFields`, and the Drive
 * menu crashed the listing on it. The migration gives it the empty mapping and leaves
 * what a table already saved alone.
 */
describe('migration 93: table Google Drive mapping', () => {
  it('fills the missing and null mappings, keeps a saved one, and a second run changes nothing', async () => {
    const { client, systemName } = Database.requireDatabase()
    const tables = client.db(systemName).collection('tables')

    const legacy = new ObjectId()
    const explicitNull = new ObjectId()
    const trashed = new ObjectId()
    const saved = new ObjectId()
    const mapping = { ...EMPTY, name: 'f-titulo', link: 'f-link' }
    await tables.insertMany([
      { _id: legacy, slug: 'antiga', name: 'Antiga' },
      {
        _id: explicitNull,
        slug: 'nula',
        name: 'Nula',
        googleDriveFields: null,
      },
      { _id: trashed, slug: 'lixo', name: 'Lixo', trashed: true },
      { _id: saved, slug: 'salva', name: 'Salva', googleDriveFields: mapping },
    ])

    const first = await MigrationScriptHelper.runMigrationScript(
      '93-migrate-table-google-drive-fields',
      ['--force'],
    )
    expect(first.code).toBe(0)

    const mappingOf = async (_id: ObjectId): Promise<unknown> =>
      (await tables.findOne({ _id }))?.googleDriveFields
    expect(await mappingOf(legacy)).toEqual(EMPTY)
    expect(await mappingOf(explicitNull)).toEqual(EMPTY)
    expect(await mappingOf(trashed)).toEqual(EMPTY)
    // What a table already saved is never overwritten.
    expect(await mappingOf(saved)).toEqual(mapping)

    const snapshotOf = async (): Promise<string> =>
      JSON.stringify(await tables.find().sort({ slug: 1 }).toArray())
    const snapshot = await snapshotOf()
    const second = await MigrationScriptHelper.runMigrationScript(
      '93-migrate-table-google-drive-fields',
      ['--force'],
    )
    expect(second.code).toBe(0)
    expect(await snapshotOf()).toBe(snapshot)
  })
})
