import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** Old `showIn*` become `permissions` (PUBLIC visible, NOBODY hidden). */
describe('migration 10: field permissions', () => {
  it('translates the showIn flags of the field without permissions', async () => {
    const { client, systemName } = Database.requireDatabase()
    const fields = client.db(systemName).collection('fields')
    const legacy = new ObjectId()
    const done = new ObjectId()
    await fields.insertMany([
      { _id: legacy, showInList: true, showInForm: false },
      { _id: done, permissions: { list: 'x' } },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '10-migrate-field-permissions',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const PUBLIC = { kind: 'PUBLIC', group: null }
    const NOBODY = { kind: 'NOBODY', group: null }
    expect((await fields.findOne({ _id: legacy }))?.permissions).toEqual({
      list: PUBLIC,
      form: NOBODY,
      detail: NOBODY,
    })
    expect((await fields.findOne({ _id: done }))?.permissions).toEqual({
      list: 'x',
    })
  })
})
