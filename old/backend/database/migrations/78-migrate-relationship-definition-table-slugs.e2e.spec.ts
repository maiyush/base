import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * Renaming a table did not update the slug copied into its relationship
 * definitions, so the relationship pointed at a table that no longer existed
 * by that name.
 */
describe('migration 78: relationship definition table slugs', () => {
  it('copies the current table slug into each stale endpoint', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const definitions = system.collection('relationship-definitions')

    const renamed = new ObjectId()
    const current = new ObjectId()
    await system.collection('tables').insertMany([
      { _id: renamed, slug: 'clientes-ativos' },
      { _id: current, slug: 'pedidos' },
    ])
    const stale = new ObjectId()
    const missingTable = new ObjectId()
    await definitions.insertMany([
      {
        _id: stale,
        source: { table: { _id: current, slug: 'pedidos' } },
        target: { table: { _id: renamed, slug: 'clientes' } },
      },
      {
        _id: missingTable,
        source: { table: { _id: new ObjectId(), slug: 'apagada' } },
        target: { table: { _id: current, slug: 'pedidos' } },
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '78-migrate-relationship-definition-table-slugs',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const fixed = await definitions.findOne({ _id: stale })
    expect(fixed?.source?.table?.slug).toBe('pedidos')
    expect(fixed?.target?.table?.slug).toBe('clientes-ativos')
    const untouched = await definitions.findOne({ _id: missingTable })
    expect(untouched?.source?.table?.slug).toBe('apagada')
  })
})
