import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** The text `label` becomes an object with the same text in each context. */
describe('migration 24: field label to object', () => {
  it('spreads the string label into list, filter, form and detail', async () => {
    const { client, systemName } = Database.requireDatabase()
    const fields = client.db(systemName).collection('fields')
    const legacy = new ObjectId()
    const current = new ObjectId()
    const label = { list: 'L', filter: 'F', form: 'Fo', detail: 'D' }
    await fields.insertMany([
      { _id: legacy, slug: 'antigo', label: 'Nome' },
      { _id: current, slug: 'atual', label },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '24-migrate-field-label-to-object',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await fields.findOne({ _id: legacy }))?.label).toEqual({
      list: 'Nome',
      filter: 'Nome',
      form: 'Nome',
      detail: 'Nome',
    })
    expect((await fields.findOne({ _id: current }))?.label).toEqual(label)
  })
})
