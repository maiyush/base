import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An old ROW log did not keep the object's audit; 13 copies creator, updater
 * and dates from the row through the log URL. Without a row, the log stays as it was.
 */
describe('migration 13: audit of the row logs', () => {
  it('fills the log from the row and leaves what it does not find', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    await system.collection('tables').insertOne({ slug: 'chamados' })
    const creator = new ObjectId()
    const updater = new ObjectId()
    const createdAt = new Date('2024-01-02T03:04:05Z')
    const { insertedId: rowId } = await data
      .collection('chamados')
      .insertOne({ creator, updater, createdAt, updatedAt: createdAt })
    const logs = system.collection('logs')
    const found = new ObjectId()
    const missing = new ObjectId()
    await logs.insertMany([
      {
        _id: found,
        object: 'ROW',
        object_id: String(rowId),
        url: `/tables/chamados/rows/${String(rowId)}?x=1`,
      },
      {
        _id: missing,
        object: 'ROW',
        object_id: String(new ObjectId()),
        url: '/tables/chamados/rows/x',
        creator: null,
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '13-migrate-backfill-logger-audit',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const projection = {
      projection: {
        _id: 0,
        creator: 1,
        updater: 1,
        objectCreatedAt: 1,
        objectUpdatedAt: 1,
      },
    }
    expect(await logs.findOne({ _id: found }, projection)).toEqual({
      creator,
      updater,
      objectCreatedAt: createdAt,
      objectUpdatedAt: createdAt,
    })
    expect(await logs.findOne({ _id: missing }, projection)).toEqual({
      creator: null,
    })
  })
})
