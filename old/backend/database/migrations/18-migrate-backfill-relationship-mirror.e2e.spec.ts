import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * Each end of the relationship keeps in `relationship.mirror` a summary of the
 * other: the field's cardinality, the definition's `visible` and the field name.
 */
describe('migration 18: denormalized relationship mirror', () => {
  it('fills the mirror on both sides', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const fields = system.collection('fields')
    const source = new ObjectId()
    const target = new ObjectId()
    await fields.insertMany([
      { _id: source, name: 'Cliente', multiple: false, relationship: {} },
      { _id: target, multiple: true, relationship: {} },
    ])
    await system.collection('relationship-definitions').insertOne({
      source: { field: { _id: source }, visible: true, label: 'Cli' },
      target: { field: { _id: target }, visible: false, label: 'Pedidos' },
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '18-migrate-backfill-relationship-mirror',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const mirrorOf = async (_id: ObjectId): Promise<unknown> =>
      (await fields.findOne({ _id }))?.relationship.mirror
    expect(await mirrorOf(source)).toEqual({
      multiple: true,
      visible: false,
      label: 'Pedidos',
    })
    expect(await mirrorOf(target)).toEqual({
      multiple: false,
      visible: true,
      label: 'Cliente',
    })
  })
})
