import { FIELD_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A table without a slug field gets the first active short text, and the live
 * row without `sharedRowSlug` gets a unique slug from it.
 */
describe('migration 08: friendly row slug', () => {
  it('assigns the field and generates the slug only where missing', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const fields = await system.collection('fields').insertMany([
      { slug: 'velho', type: FIELD_TYPE.TEXT_SHORT, trashed: true },
      { slug: 'nome', type: FIELD_TYPE.TEXT_SHORT },
    ])
    const tables = system.collection('tables')
    const { insertedId } = await tables.insertOne({
      slug: 'clientes',
      fields: Object.values(fields.insertedIds),
    })
    await data
      .collection('clientes')
      .insertMany([
        { nome: 'Ana', sharedRowSlug: 'ana' },
        { nome: 'Ana' },
        { nome: 'Bia', trashedAt: new Date() },
        { nome: '' },
      ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '08-migrate-backfill-row-slugs',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await tables.findOne({ _id: insertedId }))?.rowSlugFieldId).toEqual(
      fields.insertedIds[1],
    )
    const slugs = await data
      .collection('clientes')
      .find({}, { projection: { _id: 0, sharedRowSlug: 1 } })
      .toArray()
    expect(slugs).toHaveLength(4)
    expect(slugs[0]).toEqual({ sharedRowSlug: 'ana' })
    expect(slugs[1]?.sharedRowSlug).toMatch(/^ana-/)
    expect(slugs[2]).toEqual({})
    expect(slugs[3]).toEqual({})
  })
})
