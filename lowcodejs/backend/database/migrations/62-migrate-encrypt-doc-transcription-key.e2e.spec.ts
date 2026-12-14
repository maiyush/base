import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

import { SecretMaterial } from './_shared.secret-material'

/** The same key the migration reads from the environment. */
const crypto = new SecretMaterial('a credencial da transcricao')

/**
 * The transcription credential was in plain text. 62 encrypts it with the
 * context the application uses to open it; an already encrypted one stays byte for byte.
 */
describe('migration 62: transcription credential encrypted', () => {
  it('encrypts the plain text and does not re-encrypt', async () => {
    const { client, systemName } = Database.requireDatabase()
    const configs = client
      .db(systemName)
      .collection<{ _id: string; apiKey?: string }>('doc_transcription_config')
    await configs.insertMany([
      { _id: 'a', apiKey: 'chave-da-ia' },
      { _id: 'b', apiKey: '' },
    ])

    const first = await MigrationScriptHelper.runMigrationScript(
      '62-migrate-encrypt-doc-transcription-key',
      ['--force'],
    )
    expect(first.code).toBe(0)
    const sealed = String((await configs.findOne({ _id: 'a' }))?.apiKey)
    expect(crypto.unseal(sealed, 'doc-transcription:apiKey')).toBe(
      'chave-da-ia',
    )
    expect((await configs.findOne({ _id: 'b' }))?.apiKey).toBe('')

    const second = await MigrationScriptHelper.runMigrationScript(
      '62-migrate-encrypt-doc-transcription-key',
      ['--force'],
    )
    expect(second.code).toBe(0)
    expect((await configs.findOne({ _id: 'a' }))?.apiKey).toBe(sealed)
  })
})
