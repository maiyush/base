import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

const MIGRATION = '91-migrate-slug-unique-indexes'

/**
 * The slug check was a read before the insert; the unique index is the guarantee. A
 * database that already holds a duplicate must hear about it, not lose a document.
 */
describe('migration 91: slug unique indexes', () => {
  it('quando ha slug repetido, lista, nao apaga nada, nao cria indice e fica pendente', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const twin = new ObjectId()
    await system.collection('menus').insertMany([
      { _id: new ObjectId(), slug: 'inicio', trashed: false },
      { _id: twin, slug: 'inicio', trashed: false },
      { _id: new ObjectId(), slug: 'inicio', trashed: true },
    ])

    const run = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])

    expect(run.code).toBe(0)
    expect(run.stdout).toContain('menus: slug "inicio" repetido')
    expect(run.stdout).toContain(String(twin))
    expect(await system.collection('menus').countDocuments({})).toBe(3)
    const indexes = await system.collection('menus').indexes()
    expect(indexes.some((index) => index.unique === true)).toBe(false)
    const setting = await system.collection('settings').findOne({})
    expect(setting?.MIGRATION_SLUG_UNIQUE_INDEXES_AT ?? null).toBeNull()
  })

  it('quando esta limpo, cria os dois indices e uma segunda rodada nada muda', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    await system.collection('menus').deleteMany({})
    await system.collection('user-groups').deleteMany({})
    await system.collection('menus').insertMany([
      { _id: new ObjectId(), slug: 'inicio', trashed: false },
      { _id: new ObjectId(), slug: 'inicio', trashed: true },
    ])
    await system
      .collection('user-groups')
      .insertOne({ _id: new ObjectId(), slug: 'equipe', trashed: false })

    const first = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])
    expect(first.code).toBe(0)
    for (const collection of ['menus', 'user-groups']) {
      const indexes = await system.collection(collection).indexes()
      expect(
        indexes.some(
          (index) =>
            index.name === 'uniq_workspace_slug' && index.unique === true,
        ),
      ).toBe(true)
    }

    const second = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])
    expect(second.code).toBe(0)
    expect(await system.collection('menus').countDocuments({})).toBe(2)
  })
})
