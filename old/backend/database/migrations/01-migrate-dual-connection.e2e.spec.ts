import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The dynamic collections lived in the system database. 01 copies those of the
 * live tables to the data database and, with `--drop-source`, deletes the source.
 */
describe('migration 01: dynamic collections to the data database', () => {
  it('copies the rows of the live table and the drop deletes the source', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    await system
      .collection('tables')
      .insertMany([{ slug: 'produtos' }, { slug: 'lixo', trashed: true }])
    await system.collection('produtos').insertMany([{ nome: 'a' }])
    await system.collection('lixo').insertMany([{ nome: 'b' }])

    const copied = await MigrationScriptHelper.runMigrationScript(
      '01-migrate-dual-connection',
      ['--force'],
    )
    expect(copied.code).toBe(0)
    const rows = await data
      .collection('produtos')
      .find({}, { projection: { _id: 0 } })
      .toArray()
    expect(rows).toEqual([{ nome: 'a' }])
    expect(await data.listCollections({ name: 'lixo' }).hasNext()).toBe(false)

    const dropped = await MigrationScriptHelper.runMigrationScript(
      '01-migrate-dual-connection',
      ['--drop-source'],
    )
    expect(dropped.code).toBe(0)
    expect(await system.listCollections({ name: 'produtos' }).hasNext()).toBe(
      false,
    )
    expect(await system.listCollections({ name: 'lixo' }).hasNext()).toBe(true)
  })
})
