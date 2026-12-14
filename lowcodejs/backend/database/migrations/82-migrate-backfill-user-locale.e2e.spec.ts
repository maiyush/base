import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The account's language goes in the token claims; an account stored before
 * the field gets the base language, and one with a language keeps it.
 */
describe('migration 82: user locale backfill', () => {
  it('writes pt-BR where the locale is missing and keeps the chosen one', async () => {
    const { client, systemName } = Database.requireDatabase()
    const users = client.db(systemName).collection('users')

    const legacy = new ObjectId()
    const chosen = new ObjectId()
    await users.insertMany([
      { _id: legacy, email: 'legado@exemplo.com' },
      { _id: chosen, email: 'escolheu@exemplo.com', locale: 'es' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '82-migrate-backfill-user-locale',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const localeOf = async (_id: ObjectId): Promise<unknown> =>
      (await users.findOne({ _id }))?.locale

    expect(await localeOf(legacy)).toBe('pt-BR')
    expect(await localeOf(chosen)).toBe('es')
  })
})
