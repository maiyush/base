import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An account e-mail becomes unique in the database. With a duplicate, the index is not
 * created and the marker is not written until the operator resolves it.
 */
describe('migration 54: e-mail uniqueness', () => {
  it('with a duplicate it does not create the index and holds the marker', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)
    const users = system.collection('users')
    await users.insertMany([{ email: 'a@x.test' }, { email: 'a@x.test' }])

    const result = await MigrationScriptHelper.runMigrationScript(
      '54-migrate-user-email-unique',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await users.indexExists('email_unique')).toBe(false)
    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.MIGRATION_USER_EMAIL_UNIQUE_AT).toBeUndefined()
  })

  it('without a duplicate it creates the unique index', async () => {
    const { client, systemName } = Database.requireDatabase()
    const users = client.db(systemName).collection('users')
    await users.deleteMany({})
    await users.insertMany([{ email: 'a@x.test' }, { email: 'b@x.test' }])

    const result = await MigrationScriptHelper.runMigrationScript(
      '54-migrate-user-email-unique',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await users.indexExists('email_unique')).toBe(true)
    await expect(users.insertOne({ email: 'a@x.test' })).rejects.toThrow()
  })
})
