import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { SecretMaterial } from './_shared.secret-material'

/**
 * Migration 61 encrypts at rest the six `Setting` secrets, which ADR 0001
 * left in plain text. What matters to check is the pair: that it encrypts, and that
 * what it writes is exactly what the application can open later -- the AAD
 * must be the same on both sides (`setting:<KEY>`), and encrypting with another
 * context writes a value nobody can open.
 */
const MIGRATION = '61-migrate-encrypt-setting-secrets'

/** The same key the migration reads from the environment. */
const crypto = new SecretMaterial('os segredos do Setting')

describe('migration 61: Setting secrets encrypted at rest', () => {
  it('encrypts the plain text and the application opens it back', async () => {
    const { client, systemName } = Database.requireDatabase()
    const settings = client.db(systemName).collection('settings')

    await settings.insertOne({
      SYSTEM_NAME: 'Instalacao',
      STORAGE_SECRET_KEY: 'segredo-do-s3',
      EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
      OPENAI_API_KEY: '',
    })

    const result = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])
    expect(result.code).toBe(0)

    const doc = await settings.findOne({ SYSTEM_NAME: 'Instalacao' })

    expect(crypto.isSealed(String(doc?.STORAGE_SECRET_KEY))).toBe(true)
    expect(crypto.isSealed(String(doc?.EMAIL_PROVIDER_PASSWORD))).toBe(true)

    // The read AAD is the same one the migration used.
    expect(
      crypto.unseal(
        String(doc?.STORAGE_SECRET_KEY),
        'setting:STORAGE_SECRET_KEY',
      ),
    ).toBe('segredo-do-s3')
    expect(
      crypto.unseal(
        String(doc?.EMAIL_PROVIDER_PASSWORD),
        'setting:EMAIL_PROVIDER_PASSWORD',
      ),
    ).toBe('senha-do-smtp')

    // An empty field does not become the ciphertext of an empty string.
    expect(doc?.OPENAI_API_KEY).toBe('')
    // What is not a secret stays readable.
    expect(doc?.SYSTEM_NAME).toBe('Instalacao')
  })

  it('does not open the value with another field context', async () => {
    const { client, systemName } = Database.requireDatabase()
    const settings = client.db(systemName).collection('settings')

    await settings.insertOne({
      SYSTEM_NAME: 'Troca de contexto',
      STORAGE_SECRET_KEY: 'valor-do-s3',
    })

    // `--force` because the marker from a previous run makes the runner skip, and
    // what this case tests is the encryption, not the runner's guard.
    expect(
      (await MigrationScriptHelper.runMigrationScript(MIGRATION, ['--force']))
        .code,
    ).toBe(0)

    const doc = await settings.findOne({ SYSTEM_NAME: 'Troca de contexto' })

    // The AAD is what prevents moving the ciphertext of one field to another in the database.
    expect(
      crypto.unseal(String(doc?.STORAGE_SECRET_KEY), 'setting:LLM_API_KEY'),
    ).toBeNull()
  })

  it('running again does not re-encrypt what is already sealed', async () => {
    const { client, systemName } = Database.requireDatabase()
    const settings = client.db(systemName).collection('settings')

    await settings.insertOne({
      SYSTEM_NAME: 'Idempotente',
      MCP_SERVER_TOKEN: 'token-do-mcp',
    })

    // Always `--force`: the marker from a previous run would make both rounds
    // skip, and the test would pass without encrypting anything.
    expect(
      (await MigrationScriptHelper.runMigrationScript(MIGRATION, ['--force']))
        .code,
    ).toBe(0)
    const first = await settings.findOne({ SYSTEM_NAME: 'Idempotente' })
    const sealed = String(first?.MCP_SERVER_TOKEN)
    expect(crypto.isSealed(sealed)).toBe(true)

    expect(
      (await MigrationScriptHelper.runMigrationScript(MIGRATION, ['--force']))
        .code,
    ).toBe(0)
    const second = await settings.findOne({ SYSTEM_NAME: 'Idempotente' })

    // Byte for byte: re-encrypting would generate another IV and another ciphertext.
    expect(second?.MCP_SERVER_TOKEN).toBe(sealed)
    expect(crypto.unseal(sealed, 'setting:MCP_SERVER_TOKEN')).toBe(
      'token-do-mcp',
    )
  })
})
