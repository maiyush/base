import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * 05 wiped the `slots` of every extension; 86 restores them from the
 * stored manifest (`manifestSnapshot.placement.slots`).
 */
describe('migration 86: extension slots from the manifest', () => {
  it('restores the wiped slots and leaves the rest alone', async () => {
    const { client, systemName } = Database.requireDatabase()
    const extensions = client.db(systemName).collection('extensions')
    const wiped = new ObjectId()
    const kept = new ObjectId()
    const guard = new ObjectId()
    await extensions.insertMany([
      {
        _id: wiped,
        slots: [],
        manifestSnapshot: { placement: { slots: ['sidebar', 'header'] } },
      },
      {
        _id: kept,
        slots: ['header'],
        manifestSnapshot: { placement: { slots: ['sidebar'] } },
      },
      {
        _id: guard,
        slots: [],
        manifestSnapshot: { placement: { kind: 'ROW_ACCESS_GUARD' } },
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '86-migrate-restore-extension-slots',
      ['--force'],
    )
    expect(result.code, result.stderr).toBe(0)
    expect(result.stdout).toContain('1 extensao(oes)')

    const slotsOf = async (_id: ObjectId): Promise<unknown> =>
      (await extensions.findOne({ _id }))?.slots
    expect(await slotsOf(wiped)).toEqual(['sidebar', 'header'])
    expect(await slotsOf(kept)).toEqual(['header'])
    expect(await slotsOf(guard)).toEqual([])

    const again = await MigrationScriptHelper.runMigrationScript(
      '86-migrate-restore-extension-slots',
      ['--force'],
    )
    expect(again.code, again.stderr).toBe(0)
    expect(again.stdout).toContain('0 extensao(oes)')
  })
})
