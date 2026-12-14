import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * An installation already configured before Postgres is Mongo: 60 stamps the
 * `DATA_DRIVER` only on it; one that did not get past the setup stays unstamped.
 */
describe('migration 60: table database stamp', () => {
  it('without a finished setup it does not stamp', async () => {
    const { client, systemName } = Database.requireDatabase()
    const settings = client.db(systemName).collection('settings')
    await MigrationScriptHelper.installationSetting({ workspace: null })

    const result = await MigrationScriptHelper.runMigrationScript(
      '60-migrate-data-driver-mongo',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(
      (await settings.findOne({ workspace: null }))?.DATA_DRIVER,
    ).toBeUndefined()
  })

  it('stamps mongo on the configured installation', async () => {
    const { client, systemName } = Database.requireDatabase()
    const settings = client.db(systemName).collection('settings')
    await MigrationScriptHelper.installationSetting({ SETUP_COMPLETED: true })

    const result = await MigrationScriptHelper.runMigrationScript(
      '60-migrate-data-driver-mongo',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect((await settings.findOne({ workspace: null }))?.DATA_DRIVER).toBe(
      'mongo',
    )
  })
})
