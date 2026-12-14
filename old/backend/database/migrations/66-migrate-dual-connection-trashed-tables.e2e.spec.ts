import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * 01 copied to the data database only the tables outside the trash: the table
 * that was in the trash came back empty when restored, with its rows stuck
 * in the system database.
 */
describe('migration 66: trashed tables that 01 skipped', () => {
  it('copies the trashed table to an empty destination, and leaves the rest alone', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)

    await system.collection('tables').insertMany([
      { slug: 'arquivo-morto', trashed: true },
      { slug: 'ja-usada', trashed: true },
    ])
    await system
      .collection('arquivo-morto')
      .insertMany([{ nome: 'a' }, { nome: 'b' }])
    await system.collection('ja-usada').insertOne({ nome: 'velho' })
    await data.collection('ja-usada').insertOne({ nome: 'novo' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '66-migrate-dual-connection-trashed-tables',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const recovered = await data
      .collection('arquivo-morto')
      .find({}, { projection: { _id: 0, nome: 1 } })
      .sort({ nome: 1 })
      .toArray()
    expect(recovered).toEqual([{ nome: 'a' }, { nome: 'b' }])

    const untouched = await data
      .collection('ja-usada')
      .find({}, { projection: { _id: 0, nome: 1 } })
      .toArray()
    expect(untouched).toEqual([{ nome: 'novo' }])
  })

  it('never copies a collection an extension model owns', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)

    // A table whose slug matches an extension model: in the system database
    // that collection holds the extension's records, not rows.
    await system
      .collection('tables')
      .insertOne({ slug: 'bpm_processes', trashed: true })
    await system.collection('bpm_processes').insertOne({ nome: 'processo' })

    const result = await MigrationScriptHelper.runMigrationScript(
      '66-migrate-dual-connection-trashed-tables',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await data.collection('bpm_processes').countDocuments()).toBe(0)
  })
})
