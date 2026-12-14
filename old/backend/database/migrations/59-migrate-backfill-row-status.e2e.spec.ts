import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A row without `status` becomes `published`, or `trashed` when it has `trashedAt`; one
 * that already has a status stays.
 */
describe('migration 59: row status', () => {
  it('fills the status from the trash', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    await system.collection('tables').insertOne({ slug: 'chamados' })
    await data.collection('chamados').insertMany([
      { name: 'a', trashedAt: null },
      { name: 'b', trashedAt: new Date() },
      { name: 'c', trashedAt: null, status: 'draft' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '59-migrate-backfill-row-status',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const rows = await data
      .collection('chamados')
      .find({}, { projection: { _id: 0, name: 1, status: 1 } })
      .sort({ name: 1 })
      .toArray()
    expect(rows).toEqual([
      { name: 'a', status: 'published' },
      { name: 'b', status: 'trashed' },
      { name: 'c', status: 'draft' },
    ])
  })
})
