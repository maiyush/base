import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** The apps repository pointed to the site; it now points to the API. */
describe('migration 44: repository default url', () => {
  it('swaps only the old site address for the API address', async () => {
    const { client, systemName } = Database.requireDatabase()
    const settings = client.db(systemName).collection('settings')
    const site = new ObjectId()
    const custom = new ObjectId()
    await settings.insertMany([
      { _id: site, REPOSITORY_URL: 'https://net.lowcodejs.org' },
      { _id: custom, REPOSITORY_URL: 'https://repo.example.test' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '44-migrate-repository-default-url',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await settings.findOne({ _id: site }))?.REPOSITORY_URL).toBe(
      'https://api.net.lowcodejs.org',
    )
    expect((await settings.findOne({ _id: custom }))?.REPOSITORY_URL).toBe(
      'https://repo.example.test',
    )
  })
})
