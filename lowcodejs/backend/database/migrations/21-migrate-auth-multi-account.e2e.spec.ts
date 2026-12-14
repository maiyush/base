import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** Multi-account lives only in the cookie: 21 touches no data, it only writes the marker. */
describe('migration 21: multi-account sessions', () => {
  it('writes the marker without touching anything', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const result = await MigrationScriptHelper.runMigrationScript(
      '21-migrate-auth-multi-account',
    )
    expect(result.code).toBe(0)

    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.MIGRATION_AUTH_MULTI_ACCOUNT_AT).toBeInstanceOf(Date)
  })
})
