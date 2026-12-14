import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * 07 and 59 wrote `status: 'trashed'`, and restoring the row only clears
 * `trashedAt`: the row came back from the trash with a status the domain does not
 * know (`ROW_STATUS` is draft/published).
 */
describe('migration 63: trashed status becomes published', () => {
  it('swaps only trashed, and leaves the trash in trashedAt', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)

    await system.collection('tables').insertOne({ slug: 'pedidos' })
    const trashedAt = new Date('2026-01-01T00:00:00.000Z')
    await data.collection('pedidos').insertMany([
      { name: 'restaurada', status: 'trashed', trashedAt: null },
      { name: 'na-lixeira', status: 'trashed', trashedAt },
      { name: 'rascunho', status: 'draft', trashedAt: null },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '63-migrate-row-status-trashed-to-published',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const rows = await data
      .collection('pedidos')
      .find({}, { projection: { _id: 0, name: 1, status: 1, trashedAt: 1 } })
      .sort({ name: 1 })
      .toArray()
    expect(rows).toEqual([
      { name: 'na-lixeira', status: 'published', trashedAt },
      { name: 'rascunho', status: 'draft', trashedAt: null },
      { name: 'restaurada', status: 'published', trashedAt: null },
    ])
  })
})
