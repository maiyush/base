import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The forum message id field was hidden from the row detail, so a reply could
 * not quote the message it answers.
 */
describe('migration 68: forum message id visible in the detail', () => {
  it('opens only the mensagem-id fields hidden from the detail', async () => {
    const { client, systemName } = Database.requireDatabase()
    const fields = client.db(systemName).collection('fields')

    const hidden = new ObjectId()
    const other = new ObjectId()
    const alreadyOpen = new ObjectId()
    await fields.insertMany([
      {
        _id: hidden,
        slug: 'mensagem-id',
        permissions: { detail: { kind: 'NOBODY', group: null } },
      },
      {
        _id: other,
        slug: 'titulo',
        permissions: { detail: { kind: 'NOBODY', group: null } },
      },
      {
        _id: alreadyOpen,
        slug: 'mensagem-id',
        permissions: { detail: { kind: 'GROUP', group: 'g1' } },
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '68-migrate-forum-message-id-detail',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const detailOf = async (_id: ObjectId): Promise<unknown> =>
      (await fields.findOne({ _id }))?.permissions?.detail

    expect(await detailOf(hidden)).toEqual({ kind: 'PUBLIC', group: null })
    expect(await detailOf(other)).toEqual({ kind: 'NOBODY', group: null })
    expect(await detailOf(alreadyOpen)).toEqual({ kind: 'GROUP', group: 'g1' })
  })
})
