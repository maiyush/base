import { createCipheriv, createHash, randomBytes } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { Env } from '#start/env'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { SecretMaterial } from './_shared.secret-material'

/**
 * Migration 81 reseals with the current key whatever another key (or the old
 * `enc:v1` format) sealed. The previous-key path is covered by the unit spec
 * of `SecretCryptoBase.reseal`; here, the format upgrade and idempotency.
 */
const MIGRATION = '81-migrate-reseal-secrets-with-dedicated-key'
const CONTEXT = 'import-connection:url'

const crypto = new SecretMaterial('os segredos em repouso')

/** `enc:v1` as it was written: SHA-256 of the secret, GCM without AAD. */
function sealV1(secret: string, plaintext: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv(
    'aes-256-gcm',
    createHash('sha256').update(secret, 'utf8').digest(),
    iv,
  )
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return [
    'enc:v1',
    iv.toString('base64'),
    cipher.getAuthTag().toString('base64'),
    data.toString('base64'),
  ].join(':')
}

describe('migration 81: secrets resealed with the dedicated key', () => {
  it('reseals the old format and leaves the current one untouched', async () => {
    const { client, systemName } = Database.requireDatabase()
    const connections = client.db(systemName).collection('import-connections')
    const url = 'mongodb://origem:senha@origem.example:27017/admin'
    const current = crypto.seal(url, CONTEXT)

    await connections.insertMany([
      { name: 'v1', url: sealV1(Env.PASSWORDS_ENCRYPTION_KEY, url) },
      { name: 'v2', url: current },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(MIGRATION, [
      '--force',
    ])
    expect(result.code).toBe(0)

    const v1 = await connections.findOne({ name: 'v1' })
    expect(String(v1?.url)).toMatch(/^enc:v2:/)
    expect(crypto.unseal(String(v1?.url), CONTEXT)).toBe(url)
    expect((await connections.findOne({ name: 'v2' }))?.url).toBe(current)
  })
})
