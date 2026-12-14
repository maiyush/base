import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** A menu without `visibility` (older than the field) becomes public. */
describe('migration 11: menu visibility', () => {
  it('fills the missing or null visibility as PUBLIC and keeps the set one', async () => {
    const { client, systemName } = Database.requireDatabase()
    const menus = client.db(systemName).collection('menus')
    const missing = new ObjectId()
    const empty = new ObjectId()
    const grouped = new ObjectId()
    const group = { kind: 'GROUP', group: new ObjectId() }
    await menus.insertMany([
      { _id: missing, name: 'Sem' },
      { _id: empty, name: 'Nulo', visibility: null },
      { _id: grouped, name: 'Grupo', visibility: group },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '11-migrate-menu-visibility',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const visibilityOf = async (_id: ObjectId): Promise<unknown> =>
      (await menus.findOne({ _id }))?.visibility
    const PUBLIC = { kind: 'PUBLIC', group: null }
    expect(await visibilityOf(missing)).toEqual(PUBLIC)
    expect(await visibilityOf(empty)).toEqual(PUBLIC)
    expect(await visibilityOf(grouped)).toEqual(group)
  })
})
