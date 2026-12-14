import { randomBytes } from 'node:crypto'

import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import {
  allowLargeUploads,
  completeUpload,
  resetUploadSuite,
  sendPart,
  startUpload,
  UPLOAD_PART_SIZE,
} from '#tests/upload-fixtures'

describe('E2E Files Parts Controller', () => {
  beforeEach(resetUploadSuite)

  describe('GET /files/:_id/parts', () => {
    it('lists what was already uploaded and does not reissue a URL for the received part', async () => {
      const { cookies } = await createAuthenticatedUser()
      const content = randomBytes(512)

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: content.length,
      })

      await sendPart(created.body.parts[0].url, content)

      const parts = await supertest(kernel.server)
        .get(`/files/${created.body.file._id}/parts`)
        .set('Cookie', cookies)

      expect(parts.statusCode).toBe(200)
      expect(parts.body.uploaded).toHaveLength(1)
      expect(parts.body.uploaded[0].partNumber).toBe(1)
      // Nothing missing: the client would resume without resending anything.
      expect(parts.body.parts).toHaveLength(0)
    })

    it('reissues a URL only for the part left missing in the middle', async () => {
      await allowLargeUploads()
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'grande.bin',
        mimeType: 'application/octet-stream',
        size: UPLOAD_PART_SIZE * 2 + 32,
      })

      // Each part's size is in the signature, so each one is sent with the
      // planned size: the first one full, the last with the remaining 32 bytes.
      await sendPart(created.body.parts[0].url, randomBytes(UPLOAD_PART_SIZE))
      await sendPart(created.body.parts[2].url, randomBytes(32))

      const parts = await supertest(kernel.server)
        .get(`/files/${created.body.file._id}/parts`)
        .set('Cookie', cookies)

      expect(parts.statusCode).toBe(200)
      expect(parts.body.partCount).toBe(3)
      expect(
        parts.body.uploaded.map(
          (part: { partNumber: number }) => part.partNumber,
        ),
      ).toEqual([1, 3])
      expect(parts.body.parts).toHaveLength(1)
      expect(parts.body.parts[0].partNumber).toBe(2)
    })

    it('does not see the upload of another environment', async () => {
      const { cookies } = await createAuthenticatedUser()
      const other = await createIsolatedWorkspace({
        slug: 'outro-ambiente',
        permissionSlugs: [],
      })

      // Created in the installation (without header) and looked up inside the environment: the
      // same account, the same `_id`, and still invisible.
      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 64,
      })

      const parts = await supertest(kernel.server)
        .get(`/files/${created.body.file._id}/parts`)
        .set('Cookie', cookies)
        .set('x-workspace', other.workspace.slug)

      expect(parts.statusCode).toBe(404)
      expect(parts.body.code).toBe('FILE_UPLOAD_NOT_FOUND')
    })

    it('404 FILE_UPLOAD_NOT_FOUND for a non-existent upload', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/files/507f1f77bcf86cd799439011/parts')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_UPLOAD_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/files/507f1f77bcf86cd799439011/parts',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Files Parts refusals', () => {
  beforeEach(resetUploadSuite)

  it("answers someone else's upload with the 404 of a missing one", async () => {
    const owner = await createAuthenticatedUser()
    const other = await createAuthenticatedUser({ email: 'outro@example.com' })
    const created = await startUpload(owner.cookies, {
      fileName: 'nota.txt',
      mimeType: 'text/plain',
      size: 64,
    })

    const response = await supertest(kernel.server)
      .get(`/files/${created.body.file._id}/parts`)
      .set('Cookie', other.cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FILE_UPLOAD_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/files/nao-e-um-id/parts')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * Resuming the upload in the API suite (STO-02): the listing brings the shape of what
 * was uploaded, empties after the last part and vanishes after the complete; the URL of
 * an aborted upload no longer receives parts.
 */
describe('E2E Files Parts resume', () => {
  beforeEach(resetUploadSuite)

  it('shape of the parts, empty list at the end and 404 after the complete', async () => {
    const { cookies } = await createAuthenticatedUser()
    await allowLargeUploads()
    const data = Buffer.concat([
      Buffer.alloc(UPLOAD_PART_SIZE, 0x41),
      Buffer.alloc(1024 * 1024, 0x42),
    ])
    const created = await startUpload(cookies, {
      fileName: 'grande.txt',
      mimeType: 'text/plain',
      size: data.length,
    })
    const fileId = String(created.body.file._id)
    const parts = (): supertest.Test =>
      supertest(kernel.server)
        .get(`/files/${fileId}/parts`)
        .set('Cookie', cookies)
    const first = await sendPart(
      created.body.parts[0].url,
      data.subarray(0, UPLOAD_PART_SIZE),
    )

    const half = await parts()
    const second = await sendPart(
      half.body.parts[0].url,
      data.subarray(UPLOAD_PART_SIZE),
    )
    const full = await parts()
    await completeUpload(cookies, fileId, [
      { partNumber: 1, eTag: first.body.eTag },
      { partNumber: 2, eTag: second.body.eTag },
    ])
    const after = await parts()

    expect(half.body).toMatchObject({
      uploadId: created.body.uploadId,
      partSize: UPLOAD_PART_SIZE,
      partCount: 2,
    })
    expect(half.body.uploaded).toEqual([
      { partNumber: 1, eTag: first.body.eTag, size: UPLOAD_PART_SIZE },
    ])
    expect(full.body.parts).toEqual([])
    expect(after.statusCode).toBe(404)
    expect(after.body.code).toBe('FILE_UPLOAD_NOT_FOUND')
  })

  it('the URL of an aborted upload no longer receives parts', async () => {
    const { cookies } = await createAuthenticatedUser()
    const created = await startUpload(cookies, {
      fileName: 'abortar.txt',
      mimeType: 'text/plain',
      size: 20,
    })
    await supertest(kernel.server)
      .delete(`/files/${created.body.file._id}`)
      .set('Cookie', cookies)
      .expect(204)

    const response = await sendPart(created.body.parts[0].url, Buffer.alloc(20))

    expect([400, 403, 404]).toContain(response.statusCode)
  })
})
