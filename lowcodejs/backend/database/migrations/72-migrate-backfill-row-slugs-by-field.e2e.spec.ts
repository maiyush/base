import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A table with a slug field (`rowSlugFieldId`) and a row without `sharedRowSlug`: 72
 * generates the slug from the field value, unique in the table.
 */
describe('migration 72: row slug from the slug field', () => {
  // Bug since the origin (849734c1a): the field lookup converts the ids to
  // text (`$in: fieldIds.map(String)`), and in Mongo the field `_id` is an
  // ObjectId; no field matches and 72 fills nothing. The migration already ran
  // and is not edited (`docs/RULES.md` §2): 87 does the filling. The
  // `it.fails` stays, because it proves 72's behavior as it is, and breaks
  // if someone edits it.
  it.fails('gera o slug que falta, sem repetir o ja usado', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const { insertedId: name } = await system
      .collection('fields')
      .insertOne({ slug: 'nome', type: 'TEXT_SHORT' })
    await system
      .collection('tables')
      .insertOne({ slug: 'clientes', fields: [name], rowSlugFieldId: name })
    await data.collection('clientes').insertMany([
      { n: 1, nome: 'Ana', sharedRowSlug: 'ana' },
      { n: 2, nome: 'Ana', sharedRowSlug: null },
      { n: 3, nome: '  ', sharedRowSlug: null },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '72-migrate-backfill-row-slugs-by-field',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const slugs = await data
      .collection('clientes')
      .find({}, { projection: { _id: 0, n: 1, sharedRowSlug: 1 } })
      .sort({ n: 1 })
      .toArray()
    expect(slugs[0]).toEqual({ n: 1, sharedRowSlug: 'ana' })
    expect(slugs[1]?.sharedRowSlug).toMatch(/^ana-.+/)
    expect(slugs[2]).toEqual({ n: 3, sharedRowSlug: null })
  })
})
