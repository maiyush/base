import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * Two definitions for the same source field: the one the field points to stays,
 * the other's links move to it (without duplicating), the loser and its mirror
 * go to the trash and the partial unique index prevents the next duplicate.
 */
describe('migration 28: duplicate definitions consolidated', () => {
  it('elects the canonical one, repoints the links and creates the index', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const fields = system.collection('fields')
    const defs = system.collection('relationship-definitions')
    const links = system.collection('relationship-links')
    const tables = system.collection('tables')
    const canonical = new ObjectId()
    const loser = new ObjectId()
    const source = new ObjectId()
    const mirror = new ObjectId()
    const loserMirror = new ObjectId()
    await fields.insertMany([
      {
        _id: source,
        slug: 'pais',
        multiple: false,
        relationship: { relationshipId: canonical },
      },
      { _id: mirror, slug: 'inst', multiple: true, relationship: {} },
      { _id: loserMirror, slug: 'inst-1', multiple: true, relationship: {} },
    ])
    const { insertedId: target } = await tables.insertOne({
      slug: 'paises',
      fields: [mirror, loserMirror],
      fieldOrderList: [mirror, loserMirror],
    })
    const endpoint = (field: ObjectId): Record<string, unknown> => ({
      table: { _id: target, slug: 'paises' },
      field: { _id: field, slug: 'x' },
    })
    await defs.insertMany([
      {
        _id: canonical,
        source: { field: { _id: source } },
        target: endpoint(mirror),
        trashed: false,
        createdAt: new Date('2024-02-01'),
      },
      {
        _id: loser,
        source: { field: { _id: source } },
        target: endpoint(loserMirror),
        trashed: false,
        createdAt: new Date('2024-01-01'),
      },
    ])
    const row = new ObjectId()
    const shared = new ObjectId()
    const only = new ObjectId()
    await links.insertMany([
      { relationshipId: canonical, sourceId: row, targetId: shared },
      { relationshipId: loser, sourceId: row, targetId: shared },
      { relationshipId: loser, sourceId: row, targetId: only },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '28-migrate-relationship-dedup-consolidate',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await defs.findOne({ _id: canonical }))?.trashed).toBe(false)
    expect((await defs.findOne({ _id: loser }))?.trashed).toBe(true)
    expect((await fields.findOne({ _id: loserMirror }))?.trashed).toBe(true)
    const table = await tables.findOne({ _id: target })
    expect(table?.fields).toEqual([mirror])
    expect(table?.fieldOrderList).toEqual([mirror])
    const targets = await links
      .find({ relationshipId: canonical })
      .map((link) => String(link.targetId))
      .toArray()
    expect(targets.sort()).toEqual([String(shared), String(only)].sort())
    expect(await links.countDocuments({ relationshipId: loser })).toBe(0)
    expect((await fields.findOne({ _id: source }))?.relationship).toMatchObject(
      {
        relationshipId: canonical,
        side: 'source',
        formMode: 'select',
        mirror: { multiple: true },
      },
    )
    const indexes = await defs.indexes()
    expect(indexes.map((index) => index.name)).toContain(
      'uniq_source_field_not_trashed',
    )
  })
})
