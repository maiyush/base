import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** A file without `location` gets the installation's driver and the idle status. */
describe('migration 03: file location', () => {
  it('marks the file without a location with the setting driver', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    await MigrationScriptHelper.installationSetting({ STORAGE_DRIVER: 's3' })
    const storage = system.collection('storage')
    const legacy = new ObjectId()
    const marked = new ObjectId()
    await storage.insertMany([
      { _id: legacy, filename: 'a.png' },
      {
        _id: marked,
        filename: 'b.png',
        location: 'local',
        migration_status: 'done',
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '03-migrate-backfill-storage-location',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const projection = { _id: 0, location: 1, migration_status: 1 }
    expect(await storage.findOne({ _id: legacy }, { projection })).toEqual({
      location: 's3',
      migration_status: 'idle',
    })
    expect(await storage.findOne({ _id: marked }, { projection })).toEqual({
      location: 'local',
      migration_status: 'done',
    })
  })
})
