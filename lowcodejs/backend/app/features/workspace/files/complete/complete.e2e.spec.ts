import { randomBytes } from 'node:crypto'

import { STORAGE_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  allowLargeUploads,
  completeUpload,
  putToStorage,
  resetUploadSuite,
  s3ObjectExists,
  sendPart,
  setInstanceSetting,
  startUpload,
  UPLOAD_PART_SIZE,
  useS3TestStorage,
} from '#tests/upload-fixtures'

describe('E2E Files Complete Controller', () => {
  beforeEach(resetUploadSuite)

  describe('POST /files/:_id/complete', () => {
    it('sends the part to the signed URL and completes the upload', async () => {
      const { cookies } = await createAuthenticatedUser()
      const content = randomBytes(2048)

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: content.length,
      })

      const part = created.body.parts[0]

      // No cookie on purpose: the URL signature **is** the authorization.
      const sent = await sendPart(part.url, content)

      expect(sent.statusCode).toBe(200)
      expect(sent.body.eTag).toBeDefined()

      const completed = await completeUpload(cookies, created.body.file._id, [
        { partNumber: 1, eTag: sent.body.eTag },
      ])

      expect(completed.statusCode).toBe(200)
      expect(completed.body.status).toBe(STORAGE_STATUS.UPLOADED)
      // The final size comes from the destination, and not from what the client declared.
      expect(completed.body.size).toBe(content.length)
      expect(completed.body.uploadId).toBeNull()
    })

    it('is idempotent: completing again returns the same record', async () => {
      const { cookies } = await createAuthenticatedUser()
      const content = randomBytes(512)

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: content.length,
      })
      const sent = await sendPart(created.body.parts[0].url, content)
      const parts = [{ partNumber: 1, eTag: sent.body.eTag }]

      const first = await completeUpload(cookies, created.body.file._id, parts)
      const second = await completeUpload(cookies, created.body.file._id, parts)

      expect(first.statusCode).toBe(200)
      expect(second.statusCode).toBe(200)
      expect(second.body._id).toBe(first.body._id)
      expect(second.body.status).toBe(STORAGE_STATUS.UPLOADED)
      expect(second.body.size).toBe(content.length)
    })

    it('refuses the complete when the part ETag does not match', async () => {
      const { cookies } = await createAuthenticatedUser()
      const content = randomBytes(128)

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: content.length,
      })

      await sendPart(created.body.parts[0].url, content)

      const completed = await completeUpload(cookies, created.body.file._id, [
        { partNumber: 1, eTag: 'f'.repeat(32) },
      ])

      expect(completed.statusCode).toBe(400)
      expect(completed.body.code).toBe('FILE_UPLOAD_COMPLETE_ERROR')

      // The record cannot stay half promoted: PENDING is what allows
      // resuming, UPLOADED would make the file show up as ready without being so.
      const stored = await stores.storages
        .collection()
        .findOne({ _id: created.body.file._id })
      expect(stored?.status).toBe(STORAGE_STATUS.PENDING)
    })

    it('refuses the complete when a part is missing', async () => {
      await allowLargeUploads()
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: UPLOAD_PART_SIZE + 1,
      })

      // Only the last part (1 byte, the planned size) is uploaded; the first is missing.
      const sent = await sendPart(created.body.parts[1].url, randomBytes(1))
      expect(sent.statusCode).toBe(200)

      const completed = await completeUpload(cookies, created.body.file._id, [
        { partNumber: 2, eTag: sent.body.eTag },
      ])

      expect(completed.statusCode).toBe(400)
      expect(completed.body.code).toBe('FILE_UPLOAD_COMPLETE_ERROR')

      const stored = await stores.storages
        .collection()
        .findOne({ _id: created.body.file._id })
      expect(stored?.status).toBe(STORAGE_STATUS.PENDING)
    })

    /**
     * The cap used to be checked in `create`, against the **declared** size. One
     * could declare 1 byte and send the whole file in that single part; now
     * the signature binds the part size (`receive-part.spec.ts`), and
     * `complete` still reads the real size: the cap may have dropped between
     * `create` and the end of the upload.
     */
    it('refuses the complete when the real size blows the ceiling', async () => {
      const { cookies } = await createAuthenticatedUser()
      const content = randomBytes(64)

      const created = await startUpload(cookies, {
        fileName: 'encolheu.txt',
        mimeType: 'text/plain',
        size: content.length,
      })

      const sent = await sendPart(created.body.parts[0].url, content)
      expect(sent.statusCode).toBe(200)

      await setInstanceSetting({ FILE_UPLOAD_MAX_SIZE: 32 })

      const completed = await completeUpload(cookies, created.body.file._id, [
        { partNumber: 1, eTag: sent.body.eTag },
      ])

      expect(completed.statusCode).toBe(413)
      expect(completed.body.code).toBe('FILE_TOO_LARGE')
      // The record leaves along: leaving it PENDING would keep an already
      // refused binary taking up disk.
      expect(
        await stores.storages
          .collection()
          .findOne({ _id: created.body.file._id }),
      ).toBeNull()
    })

    it('refuses a .png with SVG bytes and deletes the record', async () => {
      const { cookies } = await createAuthenticatedUser()
      const content = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      )

      const created = await startUpload(cookies, {
        fileName: 'foto.png',
        mimeType: 'image/png',
        size: content.length,
      })
      const sent = await sendPart(created.body.parts[0].url, content)

      const completed = await completeUpload(cookies, created.body.file._id, [
        { partNumber: 1, eTag: sent.body.eTag },
      ])

      expect(completed.statusCode).toBe(422)
      expect(completed.body.code).toBe('FILE_CONTENT_MISMATCH')
      expect(
        await stores.storages
          .collection()
          .findOne({ _id: created.body.file._id }),
      ).toBeNull()
    })

    it('404 FILE_UPLOAD_NOT_FOUND for a non-existent upload', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/files/507f1f77bcf86cd799439011/complete')
        .set('Cookie', cookies)
        .send({ parts: [{ partNumber: 1, eTag: 'x' }] })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_UPLOAD_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/files/507f1f77bcf86cd799439011/complete')
        .send({ parts: [{ partNumber: 1, eTag: 'x' }] })

      expect(response.statusCode).toBe(401)
    })
  })

  // `backend.md` §5.4: each part has its own signed URL, so the signature does
  // not bound the total; `complete` reads the stored size and deletes the
  // object above the cap.
  describe('against the S3 test storage', () => {
    it('refuses a .png with SVG bytes and deletes the object', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      const content = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      )

      const created = await startUpload(cookies, {
        fileName: 'photo.png',
        mimeType: 'image/png',
        size: content.length,
      })
      const [part] = created.body.parts
      const sent = await putToStorage(part.url, content, part.headers)
      expect(sent.status).toBe(200)

      const completed = await completeUpload(cookies, created.body.file._id, [
        { partNumber: 1, eTag: sent.headers.get('etag') ?? '' },
      ])

      expect(completed.statusCode).toBe(422)
      expect(completed.body.code).toBe('FILE_CONTENT_MISMATCH')
      expect(await s3ObjectExists(created.body.file.filename)).toBe(false)
    })

    it('refuses a stored object above the cap and deletes it', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      const content = randomBytes(64)

      const created = await startUpload(cookies, {
        fileName: 'shrunk.txt',
        mimeType: 'text/plain',
        size: content.length,
      })
      const sent = await putToStorage(
        created.body.parts[0].url,
        content,
        created.body.parts[0].headers,
      )
      expect(sent.status).toBe(200)

      // The signature already binds every part to the planned size, so the
      // stored total can only pass the cap when the cap shrinks mid-upload:
      // `complete` still reads the real size and does not trust `create`.
      await setInstanceSetting({ FILE_UPLOAD_MAX_SIZE: 32 })

      const completed = await completeUpload(cookies, created.body.file._id, [
        { partNumber: 1, eTag: sent.headers.get('etag') ?? '' },
      ])

      expect(completed.statusCode).toBe(413)
      expect(completed.body.code).toBe('FILE_TOO_LARGE')
      expect(await s3ObjectExists(created.body.file.filename)).toBe(false)
    })
  })
})

describe('E2E Files Complete refusals', () => {
  beforeEach(resetUploadSuite)

  it("answers someone else's upload with the 404 of a missing one and keeps it pending", async () => {
    const owner = await createAuthenticatedUser()
    const other = await createAuthenticatedUser({ email: 'outro@example.com' })
    const created = await startUpload(owner.cookies, {
      fileName: 'nota.txt',
      mimeType: 'text/plain',
      size: 64,
    })

    const response = await completeUpload(
      other.cookies,
      created.body.file._id,
      [{ partNumber: 1, eTag: 'x' }],
    )

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FILE_UPLOAD_NOT_FOUND')
    const stored = await stores.storages
      .collection()
      .findOne({ _id: created.body.file._id })
    expect(stored?.status).toBe(STORAGE_STATUS.PENDING)
  })

  it('answers 422 VALIDATION_ERROR naming the field and keeps it pending', async () => {
    const { cookies } = await createAuthenticatedUser()
    const created = await startUpload(cookies, {
      fileName: 'nota.txt',
      mimeType: 'text/plain',
      size: 64,
    })

    const response = await supertest(kernel.server)
      .post(`/files/${created.body.file._id}/complete`)
      .set('Cookie', cookies)
      .send({ parts: 'nao-e-lista' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('parts')
    const stored = await stores.storages
      .collection()
      .findOne({ _id: created.body.file._id })
    expect(stored?.status).toBe(STORAGE_STATUS.PENDING)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/files/nao-e-um-id/complete')
      .set('Cookie', cookies)
      .send({ parts: [{ partNumber: 1, eTag: 'x' }] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * The complete in the API suite (STO-01): a missing part or a wrong ETag leave
 * the upload pending and resumable, an invalid body is refused, and the right complete
 * after the errors finishes; repeated parts do not promote a corrupted file.
 */
describe('E2E Files Complete after refusals', () => {
  beforeEach(resetUploadSuite)

  it('errors leave the upload pending; the right complete afterwards finishes', async () => {
    const { cookies } = await createAuthenticatedUser()
    await allowLargeUploads()
    const two = Buffer.concat([
      Buffer.alloc(UPLOAD_PART_SIZE, 0x62),
      Buffer.alloc(1024, 0x63),
    ])
    const created = await startUpload(cookies, {
      fileName: 'duas.txt',
      mimeType: 'text/plain',
      size: two.length,
    })
    const fileId = String(created.body.file._id)
    const first = await sendPart(
      created.body.parts[0].url,
      two.subarray(0, UPLOAD_PART_SIZE),
    )
    const second = await sendPart(
      created.body.parts[1].url,
      two.subarray(UPLOAD_PART_SIZE),
    )
    const firstPart = { partNumber: 1, eTag: String(first.body.eTag) }
    const both = [firstPart, { partNumber: 2, eTag: String(second.body.eTag) }]

    const missing = await completeUpload(cookies, fileId, [firstPart])
    const wrongTag = await completeUpload(cookies, fileId, [
      { partNumber: 1, eTag: first.body.eTag },
      { partNumber: 2, eTag: 'f'.repeat(32) },
    ])
    const parts = await supertest(kernel.server)
      .get(`/files/${fileId}/parts`)
      .set('Cookie', cookies)
    const zero = await completeUpload(cookies, fileId, [
      { partNumber: 0, eTag: 'x' },
    ])
    const done = await completeUpload(cookies, fileId, both)

    for (const response of [missing, wrongTag]) {
      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('FILE_UPLOAD_COMPLETE_ERROR')
    }
    expect(missing.body.errors.parts).toBeTruthy()
    expect(parts.statusCode).toBe(200)
    expect(zero.statusCode).toBe(422)
    expect(done.statusCode).toBe(200)
    expect(done.body.size).toBe(two.length)
  })

  // With the default ceiling of 10 MiB the duplicate (16 MiB) falls into the real size
  // ceiling; any refusal protects what matters.
  it('repeated parts do not promote a corrupted file', async () => {
    const { cookies } = await createAuthenticatedUser()
    const two = Buffer.concat([
      Buffer.alloc(UPLOAD_PART_SIZE, 0x31),
      Buffer.alloc(512, 0x32),
    ])
    const created = await startUpload(cookies, {
      fileName: 'repetida.txt',
      mimeType: 'text/plain',
      size: two.length,
    })
    const first = await sendPart(
      created.body.parts[0].url,
      two.subarray(0, UPLOAD_PART_SIZE),
    )
    await sendPart(created.body.parts[1].url, two.subarray(UPLOAD_PART_SIZE))

    const response = await completeUpload(cookies, created.body.file._id, [
      { partNumber: 1, eTag: first.body.eTag },
      { partNumber: 1, eTag: first.body.eTag },
    ])

    expect([400, 413, 422]).toContain(response.statusCode)
  })
})
