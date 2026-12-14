import { type Document, ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** `slot` (text) becomes `slots` (list); no slot, empty list. */
describe('migration 05: slot to slots', () => {
  const migrate = async (
    docs: Array<{ _id: ObjectId; slot?: unknown; slots?: unknown }>,
  ): Promise<(_id: ObjectId) => Promise<Document | null>> => {
    const { client, systemName } = Database.requireDatabase()
    const extensions = client.db(systemName).collection('extensions')
    await extensions.insertMany(docs)
    const result = await MigrationScriptHelper.runMigrationScript(
      '05-migrate-extension-slots',
      ['--force'],
    )
    expect(result.code).toBe(0)
    return (_id) =>
      extensions.findOne({ _id }, { projection: { _id: 0, slot: 1, slots: 1 } })
  }

  it('an empty slot becomes an empty list', async () => {
    const empty = new ObjectId()
    const slotsOf = await migrate([{ _id: empty, slot: null }])
    expect(await slotsOf(empty)).toEqual({ slots: [] })
  })

  // Bug: step 2 filters `{ slot: null }`, which in Mongo matches the missing key;
  // every `slots` (the one step 1 wrote and the already migrated one) goes back to `[]`. The
  // migration already ran on every installation and is not edited (`docs/RULES.md` §2):
  // 86 restores the `slots` from the manifest. The `it.fails` stays, because it proves
  // 05's behavior as it is, and breaks if someone edits it.
  it.fails('slot de texto vira a lista com ele', async () => {
    const single = new ObjectId()
    const slotsOf = await migrate([{ _id: single, slot: 'sidebar' }])
    expect(await slotsOf(single)).toEqual({ slots: ['sidebar'] })
  })

  it.fails('o ja migrado fica como estava', async () => {
    const done = new ObjectId()
    const slotsOf = await migrate([{ _id: done, slots: ['header'] }])
    expect(await slotsOf(done)).toEqual({ slots: ['header'] })
  })
})
