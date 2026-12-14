import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** An N:N mirror (both sides multiple) now opens in `manage`. */
describe('migration 25: relationship form mode', () => {
  it('sets formMode manage only on N:N relationship fields', async () => {
    const { client, systemName } = Database.requireDatabase()
    const fields = client.db(systemName).collection('fields')
    const manyToMany = new ObjectId()
    const oneToMany = new ObjectId()
    const text = new ObjectId()
    await fields.insertMany([
      {
        _id: manyToMany,
        type: 'RELATIONSHIP',
        multiple: true,
        relationship: { mirror: { multiple: true }, formMode: 'select' },
      },
      {
        _id: oneToMany,
        type: 'RELATIONSHIP',
        multiple: true,
        relationship: { mirror: { multiple: false } },
      },
      { _id: text, type: 'TEXT_SHORT', multiple: true },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '25-migrate-relationship-backfill-form-mode',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const formModeOf = async (_id: ObjectId): Promise<unknown> =>
      (await fields.findOne({ _id }))?.relationship?.formMode
    expect(await formModeOf(manyToMany)).toBe('manage')
    expect(await formModeOf(oneToMany)).toBeUndefined()
    expect(await formModeOf(text)).toBeUndefined()
  })
})
