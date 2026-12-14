import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** A file older than multipart upload stays marked as already uploaded. */
describe('migration 43: storage multipart fields', () => {
  it('marks files without status as UPLOADED and keeps the others', async () => {
    const { client, systemName } = Database.requireDatabase()
    const storage = client.db(systemName).collection('storage')
    const legacy = new ObjectId()
    const pending = new ObjectId()
    await storage.insertMany([
      { _id: legacy, filename: 'a.png' },
      { _id: pending, filename: 'b.png', status: 'PENDING', uploadId: 'u-1' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '43-migrate-storage-multipart-fields',
      ['--force'],
    )
    expect(result.code).toBe(0)

    expect(await storage.findOne({ _id: legacy })).toMatchObject({
      status: 'UPLOADED',
      optimization: 'done',
      uploadId: null,
      partSize: null,
      owner: null,
    })
    expect(await storage.findOne({ _id: pending })).toMatchObject({
      status: 'PENDING',
      uploadId: 'u-1',
    })
  })
})
