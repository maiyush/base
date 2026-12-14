import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

const MIGRATION = '94-migrate-user-metadata-group-slug-unique'
const COLLECTION = 'user-metadata-groups'

/**
 * The slug check was a read before the insert; the unique index is the guarantee. A
 * database that already holds a duplicate must hear about it, not lose a group.
 */
describe('migration 94: user metadata group slug unique', () => {
  it('quando ha slug repetido, lista, nao apaga nada, nao cria indice e fica pendente', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    await system.collection(COLLECTION).deleteMany({})
    await system.collection(COLLECTION).dropIndexes()
    const twin = new ObjectId()
    await system.collection(COLLECTION).insertMany([
      { _id: new ObjectId(), slug: 'rh', trashed: false },
      { _id: twin, slug: 'rh', trashed: false },
      { _id: new ObjectId(), slug: 'rh', trashed: true },
    ])

    const run = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])

    expect(run.code).toBe(0)
    expect(run.stdout).toContain(`${COLLECTION}: slug "rh" repetido`)
    expect(run.stdout).toContain(String(twin))
    expect(await system.collection(COLLECTION).countDocuments({})).toBe(3)
    const indexes = await system.collection(COLLECTION).indexes()
    expect(indexes.some((index) => index.name === 'uniq_slug')).toBe(false)
    const setting = await system.collection('settings').findOne({})
    expect(
      setting?.MIGRATION_USER_METADATA_GROUP_SLUG_UNIQUE_AT ?? null,
    ).toBeNull()
  })

  it('quando esta limpo, cria o indice e uma segunda rodada nada muda', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    await system.collection(COLLECTION).deleteMany({})
    await system.collection(COLLECTION).insertMany([
      { _id: new ObjectId(), slug: 'rh', trashed: false },
      { _id: new ObjectId(), slug: 'rh', trashed: true },
    ])

    const first = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])
    expect(first.code).toBe(0)
    const indexes = await system.collection(COLLECTION).indexes()
    expect(
      indexes.some(
        (index) => index.name === 'uniq_slug' && index.unique === true,
      ),
    ).toBe(true)

    const second = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])
    expect(second.code).toBe(0)
    expect(await system.collection(COLLECTION).countDocuments({})).toBe(2)
  })
})
