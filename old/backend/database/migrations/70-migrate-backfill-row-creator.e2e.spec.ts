import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The form auto-save did not write the `creator` (fixed in ec80cfc) and
 * the `PUT` that publishes does not touch it: the old rows were left with the Creator
 * column empty. 70 copies the `updater` into them.
 */
describe('migration 70: empty creator gets the updater', () => {
  it('fills only the row without creator and with updater', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)

    const savedBy = new ObjectId()
    const createdBy = new ObjectId()
    await system.collection('tables').insertOne({ slug: 'chamados' })
    await data.collection('chamados').insertMany([
      { name: 'antiga', creator: null, updater: savedBy },
      { name: 'sem-chave', updater: savedBy },
      { name: 'nova', creator: createdBy, updater: savedBy },
      { name: 'sem-ninguem', creator: null, updater: null },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '70-migrate-backfill-row-creator',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const rows = await data
      .collection('chamados')
      .find({}, { projection: { _id: 0, name: 1, creator: 1 } })
      .sort({ name: 1 })
      .toArray()
    expect(rows).toEqual([
      { name: 'antiga', creator: savedBy },
      { name: 'nova', creator: createdBy },
      { name: 'sem-chave', creator: savedBy },
      { name: 'sem-ninguem', creator: null },
    ])
  })
})
