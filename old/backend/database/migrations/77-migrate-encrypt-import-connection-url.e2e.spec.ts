import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { SecretMaterial } from './_shared.secret-material'

/**
 * Migration 77 seals the clear-text source URL of the installation-import
 * connections with the AAD the application reads it with.
 */
const MIGRATION = '77-migrate-encrypt-import-connection-url'

const crypto = new SecretMaterial('a URL das conexoes de origem')

describe('migration 77: import connection URL encrypted at rest', () => {
  it('seals the clear text and the application opens it back', async () => {
    const { client, systemName } = Database.requireDatabase()
    const connections = client.db(systemName).collection('import-connections')
    const url = 'mongodb://origem:senha-da-origem@origem.example:27017/admin'

    await connections.insertOne({ name: 'Origem legada', url })

    const result = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])
    expect(result.code).toBe(0)

    const doc = await connections.findOne({ name: 'Origem legada' })
    const stored = String(doc?.url)
    expect(crypto.isSealed(stored)).toBe(true)
    expect(stored).not.toContain('senha-da-origem')
    expect(crypto.unseal(stored, 'import-connection:url')).toBe(url)
  })

  it('does not seal an already sealed value again', async () => {
    const { client, systemName } = Database.requireDatabase()
    const connections = client.db(systemName).collection('import-connections')
    const sealed = crypto.seal('mongodb://a:b@c/d', 'import-connection:url')

    await connections.insertOne({ name: 'Origem cifrada', url: sealed })

    expect(
      (await MigrationScriptHelper.runMigrationScript(MIGRATION, ['--force']))
        .code,
    ).toBe(0)

    const doc = await connections.findOne({ name: 'Origem cifrada' })
    expect(doc?.url).toBe(sealed)
  })
})
