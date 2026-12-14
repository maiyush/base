import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { STORAGE_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedStorage, stores } from '#tests/stores-fixtures'
import { resetUploadSuite, sendPart, startUpload } from '#tests/upload-fixtures'

/**
 * `DELETE /files/:_id`: cancels a multipart upload (PENDING) of the user
 * themselves and deletes the record. It always answered 500 after the migration
 * (`document.deleteOne()` on a raw document, 104ff9fcb) and had no spec.
 */
describe('E2E File Delete Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  it('deletes the pending upload of the user themselves', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const pending = await seedStorage({
      filename: 'grande.zip',
      mimetype: 'application/zip',
      size: 1024,
      status: STORAGE_STATUS.PENDING,
      uploadId: 'upload-1',
      owner: user._id,
    })

    const response = await supertest(kernel.server)
      .delete(`/files/${pending._id}`)
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(204)
    expect(
      await stores.storages.collection().countDocuments({ _id: pending._id }),
    ).toBe(0)
  })

  it('404 for an upload of the actor that is already completed', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const done = await seedStorage({
      filename: 'pronto.zip',
      mimetype: 'application/zip',
      size: 1,
      status: STORAGE_STATUS.UPLOADED,
      owner: user._id,
    })

    const response = await supertest(kernel.server)
      .delete(`/files/${done._id}`)
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FILE_UPLOAD_NOT_FOUND')
    expect(await stores.storages.collection().countDocuments({})).toBe(1)
  })

  it('204 without touching an upload of another user', async () => {
    const { cookies } = await createAuthenticatedUser()
    const other = await createAuthenticatedUser({
      email: 'outro@lowcodejs.test',
    })
    const alien = await seedStorage({
      filename: 'alheio.zip',
      mimetype: 'application/zip',
      size: 1,
      status: STORAGE_STATUS.PENDING,
      owner: other.user._id,
    })

    // For the actor that upload does not exist: same answer as one already
    // aborted, and nothing about the other user's record leaks.
    const response = await supertest(kernel.server)
      .delete(`/files/${alien._id}`)
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(204)
    expect(await stores.storages.collection().countDocuments({})).toBe(1)
  })

  it('requires authentication', async () => {
    const response = await supertest(kernel.server).delete(
      '/files/507f1f77bcf86cd799439011',
    )
    expect(response.statusCode).toBe(401)
  })
})

describe('E2E File Delete Controller (upload flow)', () => {
  beforeEach(resetUploadSuite)

  describe('DELETE /files/:_id', () => {
    it('aborts the upload in progress and removes the record', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 256,
      })

      const aborted = await supertest(kernel.server)
        .delete(`/files/${created.body.file._id}`)
        .set('Cookie', cookies)

      expect(aborted.statusCode).toBe(204)
      expect(
        await stores.storages
          .collection()
          .findOne({ _id: created.body.file._id }),
      ).toBeNull()
    })

    it('is idempotent: aborting again answers 204', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 256,
      })

      for (let attempt = 0; attempt < 2; attempt++) {
        const aborted = await supertest(kernel.server)
          .delete(`/files/${created.body.file._id}`)
          .set('Cookie', cookies)
        expect(aborted.statusCode).toBe(204)
      }
    })

    it('discards from the disk the parts already received', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 256,
      })

      await sendPart(created.body.parts[0].url, randomBytes(256))

      const directory = join(
        process.cwd(),
        '_storage',
        '.uploads',
        created.body.uploadId,
      )
      expect(existsSync(directory)).toBe(true)

      await supertest(kernel.server)
        .delete(`/files/${created.body.file._id}`)
        .set('Cookie', cookies)

      // Without this, every abandoned upload would leave its pieces taking up disk.
      expect(existsSync(directory)).toBe(false)
    })
  })
})
