import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The input validator lowercases the e-mail; an account stored with capitals
 * would stop matching at sign-in.
 */
describe('migration 69: user e-mail in lower case', () => {
  it('lowercases the e-mail and leaves a colliding one for the operator', async () => {
    const { client, systemName } = Database.requireDatabase()
    const users = client.db(systemName).collection('users')

    const mixed = new ObjectId()
    const colliding = new ObjectId()
    const owner = new ObjectId()
    await users.insertMany([
      { _id: mixed, email: 'Ana.Souza@Exemplo.com' },
      { _id: colliding, email: 'BRUNO@exemplo.com' },
      { _id: owner, email: 'bruno@exemplo.com' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '69-migrate-user-email-lowercase',
      ['--force'],
    )
    expect(result.code).toBe(0)
    expect(result.stdout).toContain(String(colliding))

    const emailOf = async (_id: ObjectId): Promise<unknown> =>
      (await users.findOne({ _id }))?.email

    expect(await emailOf(mixed)).toBe('ana.souza@exemplo.com')
    expect(await emailOf(colliding)).toBe('BRUNO@exemplo.com')
    expect(await emailOf(owner)).toBe('bruno@exemplo.com')
  })
})
