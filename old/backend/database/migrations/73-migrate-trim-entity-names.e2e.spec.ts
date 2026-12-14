import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The validators now trim names; a name stored with spaces at the ends would
 * not match a search or a uniqueness check.
 */
/** The no-break space, which `trim()` removes like any other space. */
const NO_BREAK_SPACE = String.fromCharCode(0xa0)

describe('migration 73: entity names without padding', () => {
  it('trims padded names in the four collections and keeps blank ones', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const ids = {
      users: new ObjectId(),
      'user-groups': new ObjectId(),
      tables: new ObjectId(),
      menus: new ObjectId(),
    }
    for (const [collection, _id] of Object.entries(ids)) {
      await system
        .collection(collection)
        .insertOne({ _id, name: `${NO_BREAK_SPACE} Nome ${collection} ` })
    }
    const blank = new ObjectId()
    const clean = new ObjectId()
    await system.collection('tables').insertMany([
      { _id: blank, name: '   ' },
      { _id: clean, name: 'Sem espaco' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '73-migrate-trim-entity-names',
      ['--force'],
    )
    expect(result.code).toBe(0)

    for (const [collection, _id] of Object.entries(ids)) {
      const document = await system.collection(collection).findOne({ _id })
      expect(document?.name).toBe(`Nome ${collection}`)
    }
    const tables = system.collection('tables')
    expect((await tables.findOne({ _id: blank }))?.name).toBe('   ')
    expect((await tables.findOne({ _id: clean }))?.name).toBe('Sem espaco')
  })
})
