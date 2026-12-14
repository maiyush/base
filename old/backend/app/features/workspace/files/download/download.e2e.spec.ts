import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import {
  completeUpload,
  pathOf,
  resetUploadSuite,
  S3_TEST_STORAGE,
  sendPart,
  setInstanceSetting,
  startUpload,
  uploadFile,
  uploadToS3,
  useS3TestStorage,
} from '#tests/upload-fixtures'

describe('E2E Files Download Controller', () => {
  beforeEach(resetUploadSuite)

  describe('GET /files/:_id/download', () => {
    it('does not issue a pre-signed URL to whoever is neither owner nor privileged', async () => {
      const owner = await createAuthenticatedUser()
      const uploaded = await uploadFile(owner.cookies, 'do-outro.txt')

      const intruder = await createAuthenticatedUserInGroup({
        groupSlug: 'colaborador',
        groupName: 'Colaborador',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .get(`/files/${uploaded.body._id}/download`)
        .set('Cookie', intruder.cookies)

      // Trading an `_id` for a one-hour URL was the cheapest path to
      // download someone else's file.
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_NOT_FOUND')
    })

    it('issues it to the owner', async () => {
      const { cookies } = await createAuthenticatedUser()
      const uploaded = await uploadFile(cookies, 'meu.txt')

      const response = await supertest(kernel.server)
        .get(`/files/${uploaded.body._id}/download`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.url).toContain('signature=')
    })

    it('404 FILE_NOT_FOUND for a non-existent file', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/files/507f1f77bcf86cd799439011/download')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/files/507f1f77bcf86cd799439011/download',
      )

      expect(response.statusCode).toBe(401)
    })
  })

  // `backend.md` §5.4: private bucket, short signed reads, and an active type
  // never served inline.
  describe('against the S3 test storage', () => {
    it('keeps the object private: an anonymous GET gets 403', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      const uploaded = await uploadToS3(cookies, {
        fileName: 'private.txt',
        mimeType: 'text/plain',
        content: Buffer.from('secret'),
      })
      expect(uploaded.statusCode).toBe(200)

      const anonymous = await fetch(
        `${S3_TEST_STORAGE.endpoint}/${S3_TEST_STORAGE.bucket}/${uploaded.body.filename}`,
      )

      expect(anonymous.status).toBe(403)
    })

    it('serves SVG as attachment even when inline is asked', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      await setInstanceSetting({ FILE_UPLOAD_ACCEPTED: 'svg' })
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      )
      const uploaded = await uploadToS3(cookies, {
        fileName: 'logo.svg',
        mimeType: 'image/svg+xml',
        content: svg,
      })
      expect(uploaded.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .get(`/files/${uploaded.body._id}/download?download=false`)
        .set('Cookie', cookies)
      expect(response.statusCode).toBe(200)

      const read = await fetch(response.body.url)
      expect(read.status).toBe(200)
      expect(read.headers.get('content-disposition') ?? '').toMatch(
        /^attachment/,
      )
    })
  })
})

/**
 * The upload and download cycle of the API suite (STO-01): the part URL is valid for
 * ~12 h and is single use, PENDING does not download, the download returns the signed
 * URL with the deadline, `download=true` asks for an attachment, the URL serves the content
 * equally and without a signature does not serve, and MASTER downloads someone else's file.
 */
describe('E2E Files Download cycle', () => {
  beforeEach(resetUploadSuite)

  it('from PENDING to the signed download, with the refusals of each step', async () => {
    const owner = await createAuthenticatedUser()
    const master = await createAuthenticatedUser({
      email: 'master-baixa@example.com',
    })
    const content = Buffer.concat([
      Buffer.from('%PDF-1.4\n'),
      Buffer.alloc(100 * 1024 - 9, 0x20),
    ])
    const created = await startUpload(owner.cookies, {
      fileName: 'teste.pdf',
      mimeType: 'application/pdf',
      size: content.length,
    })
    const fileId = String(created.body.file._id)
    const partUrl = new URL(created.body.parts[0].url)
    const download = (
      who: string[],
      query: Record<string, string> = {},
    ): supertest.Test =>
      supertest(kernel.server)
        .get(`/files/${fileId}/download`)
        .query(query)
        .set('Cookie', who)
    const expires = Number(partUrl.searchParams.get('expires'))
    let expiresMs = expires
    if (expires < 1e12) expiresMs = expires * 1000
    const hours = (expiresMs - Date.now()) / 3_600_000

    const pending = await download(owner.cookies)
    const sent = await sendPart(partUrl.toString(), content)
    const again = await sendPart(partUrl.toString(), content)
    const completed = await completeUpload(owner.cookies, fileId, [
      { partNumber: 1, eTag: sent.body.eTag },
    ])
    const signed = await download(owner.cookies)
    const asAttachment = await download(owner.cookies, { download: 'true' })
    const invalid = await download(owner.cookies, { download: 'talvez' })
    const byMaster = await download(master.cookies)
    const served = await supertest(kernel.server).get(pathOf(signed.body.url))
    const bare = await supertest(kernel.server).get(
      new URL(signed.body.url).pathname,
    )
    const traversal = await supertest(kernel.server).get(
      '/storage/..%2F..%2Fetc%2Fpasswd',
    )

    expect(completed.statusCode).toBe(200)
    expect(hours).toBeGreaterThan(11.5)
    expect(hours).toBeLessThan(12.5)
    expect(pending.statusCode).toBe(404)
    expect(pending.body.code).toBe('FILE_NOT_FOUND')
    expect(sent.headers.etag).toBe(`"${sent.body.eTag}"`)
    expect(again.statusCode).toBe(400)
    expect(again.body.code).toBe('FILE_UPLOAD_PART_ERROR')
    expect(signed.body).toMatchObject({
      originalName: 'teste.pdf',
      mimetype: 'application/pdf',
      size: content.length,
      expiresIn: 3600,
    })
    expect(String(asAttachment.body.url)).toContain('download=1')
    expect(invalid.statusCode).toBe(422)
    expect(byMaster.statusCode).toBe(200)
    expect(served.statusCode).toBe(200)
    expect(Buffer.from(served.body).equals(content)).toBe(true)
    expect(bare.statusCode).toBe(403)
    expect([400, 403, 404]).toContain(traversal.statusCode)
    expect(traversal.text).not.toContain('root:')
  })

  it('id malformado 422', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/files/abc/download')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
