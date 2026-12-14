import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The Kanban template created its column field locked, so the owner could not
 * edit the column options.
 */
describe('migration 76: Kanban list field unlocked', () => {
  it('unlocks only the lista dropdown of Kanban tables', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const fields = system.collection('fields')

    const kanbanList = new ObjectId()
    const nativeList = new ObjectId()
    const otherField = new ObjectId()
    const gridList = new ObjectId()
    await fields.insertMany([
      { _id: kanbanList, slug: 'lista', type: 'DROPDOWN', locked: true },
      {
        _id: nativeList,
        slug: 'lista',
        type: 'DROPDOWN',
        locked: true,
        native: true,
      },
      { _id: otherField, slug: 'titulo', type: 'TEXT_SHORT', locked: true },
      { _id: gridList, slug: 'lista', type: 'DROPDOWN', locked: true },
    ])
    await system.collection('tables').insertMany([
      { style: 'KANBAN', fields: [kanbanList, nativeList, otherField] },
      { style: 'LIST', fields: [gridList] },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '76-migrate-unlock-kanban-list',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const lockedOf = async (_id: ObjectId): Promise<unknown> =>
      (await fields.findOne({ _id }))?.locked

    expect(await lockedOf(kanbanList)).toBe(false)
    expect(await lockedOf(nativeList)).toBe(true)
    expect(await lockedOf(otherField)).toBe(true)
    expect(await lockedOf(gridList)).toBe(true)
  })
})
