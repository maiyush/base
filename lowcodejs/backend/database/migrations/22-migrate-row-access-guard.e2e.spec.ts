import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** The row guard is a runtime rule: 22 touches no data, only the marker. */
describe('migration 22: row access guard', () => {
  it('writes the marker without touching anything', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const result = await MigrationScriptHelper.runMigrationScript(
      '22-migrate-row-access-guard',
    )
    expect(result.code).toBe(0)

    const setting = await system
      .collection('settings')
      .findOne({ workspace: null })
    expect(setting?.MIGRATION_ROW_ACCESS_GUARD_AT).toBeInstanceOf(Date)
  })
})
