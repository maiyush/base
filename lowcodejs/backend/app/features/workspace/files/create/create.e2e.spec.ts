import { randomBytes } from 'node:crypto'

import { STORAGE_STATUS } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { UPLOAD_URL_TTL_SECONDS } from '#services/storage/storage.contract'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  allowLargeUploads,
  completeUpload,
  putToStorage,
  resetUploadSuite,
  sendPart,
  setInstanceSetting,
  startUpload,
  UPLOAD_PART_SIZE,
  useS3TestStorage,
} from '#tests/upload-fixtures'

describe('E2E Files Create Controller', () => {
  beforeEach(resetUploadSuite)

  describe('POST /files', () => {
    it('stores the record as PENDING and returns one URL per part', async () => {
      const { cookies } = await createAuthenticatedUser()
      const content = randomBytes(1024)

      const response = await startUpload(cookies, {
        fileName: 'contrato.pdf',
        mimeType: 'application/pdf',
        size: content.length,
      })

      expect(response.statusCode).toBe(201)
      expect(response.body.file.status).toBe(STORAGE_STATUS.PENDING)
      expect(response.body.partCount).toBe(1)
      expect(response.body.parts).toHaveLength(1)
      expect(response.body.parts[0].partNumber).toBe(1)
      expect(response.body.partSize).toBeGreaterThan(0)

      // The binary did not come in the request: the size is the declared one.
      const stored = await stores.storages
        .collection()
        .findOne({ _id: response.body.file._id })
      expect(stored?.size).toBe(content.length)
    })

    it('slices the large file and issues one URL per part', async () => {
      await allowLargeUploads()
      const { cookies } = await createAuthenticatedUser()

      // 15 GiB is the product ceiling; in 8 MiB parts it gives exactly 1920 parts.
      // No byte travels: `create` only receives the declared size, and that is
      // what makes the huge file case testable.
      const response = await startUpload(cookies, {
        fileName: 'backup.bin',
        mimeType: 'application/octet-stream',
        size: 15 * 1024 * 1024 * 1024,
      })

      expect(response.statusCode).toBe(201)
      expect(response.body.partSize).toBe(UPLOAD_PART_SIZE)
      expect(response.body.partCount).toBe(1920)
      expect(response.body.parts).toHaveLength(1920)
      expect(response.body.parts[0].partNumber).toBe(1)
      expect(response.body.parts[1919].partNumber).toBe(1920)
    })

    it('does not open an extra part when a remainder smaller than the chunk is left', async () => {
      await allowLargeUploads()
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'quase.bin',
        mimeType: 'application/octet-stream',
        size: UPLOAD_PART_SIZE * 2 + 1,
      })

      expect(response.body.partCount).toBe(3)
      expect(response.body.parts).toHaveLength(3)
    })

    it('refuses a file above the configured limit', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'gigante.bin',
        mimeType: 'application/octet-stream',
        size: 14 * 1024 * 1024 * 1024,
      })

      // `backend.md` §5.4: above the cap is a validation rule, 422, and no
      // record or URL is created.
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('FILE_TOO_LARGE')
      expect(response.body.parts).toBeUndefined()
      expect(await stores.storages.collection().countDocuments()).toBe(0)
    })

    it('requires authentication', async () => {
      const response = await supertest(kernel.server).post('/files').send({
        fileName: 'a.txt',
        mimeType: 'text/plain',
        size: 10,
      })

      expect(response.statusCode).toBe(401)
    })

    /**
     * The `staticName` comes from the request body. Without the closed list it became
     * the raw base of the key, and the key **is** the path on disk: writing to
     * `app/extensions/` means code imported on the next boot.
     */
    it('ignores a staticName outside the fixed list', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 64,
        staticName: '../../app/dist/index.js',
      })

      expect(response.statusCode).toBe(201)
      expect(response.body.file.filename).not.toContain('..')
      expect(response.body.file.filename).toMatch(
        /(^|\/)[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.txt$/,
      )
    })

    it('keeps a name with ../ only as metadata; the key is a UUID', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: '../../etc/passwd.txt',
        mimeType: 'text/plain',
        size: 64,
      })

      expect(response.statusCode).toBe(201)
      expect(response.body.file.originalName).toBe('../../etc/passwd.txt')
      expect(response.body.file.filename).not.toContain('..')
      expect(response.body.file.filename).toMatch(
        /(^|\/)[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.txt$/,
      )
    })

    it('preserves the fixed branding name', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'marca.png',
        mimeType: 'image/png',
        size: 64,
        staticName: 'logo-small',
      })

      expect(response.statusCode).toBe(201)
      // An optimizable image is born `.webp`; what matters here is the stable base.
      expect(response.body.file.filename).toMatch(/(^|\/)logo-small\.webp$/)
    })
  })

  describe('accepted extension', () => {
    it('refuses an extension outside FILE_UPLOAD_ACCEPTED', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'shell.html',
        mimeType: 'text/html',
        size: 64,
      })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('FILE_EXTENSION_NOT_ALLOWED')
      expect(await stores.storages.collection().countDocuments({})).toBe(0)
    })

    /**
     * The rich text editor converts the image to WebP **before** sending and
     * already sends the renamed file. Without this rule, an operator with the default list
     * (`jpg;jpeg;png;pdf`) saw every image upload of the editor die
     * with 422 -- even having allowed PNG.
     */
    it('accepts .webp when the list accepts the image that becomes webp', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'foto.webp',
        mimeType: 'image/webp',
        size: 64,
      })

      expect(response.statusCode).toBe(201)
    })

    it('refuses .webp when the list accepts no image at all', async () => {
      // `beforeEach` leaves `png` in the list, and it is what makes `.webp` pass
      // in the case above. Here the list loses every image.
      await setInstanceSetting({ FILE_UPLOAD_ACCEPTED: 'pdf;txt' })

      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'foto.webp',
        mimeType: 'image/webp',
        size: 64,
      })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('FILE_EXTENSION_NOT_ALLOWED')
    })

    /**
     * The extension comes from the sent name and enters the key, which **is** the path on
     * disk. The `pop()` of `nota.php/../../boot.js` was `php/../../boot.js`.
     */
    it('refuses an extension that carries a path', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'nota.txt/../../boot.js',
        mimeType: 'text/plain',
        size: 64,
      })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('FILE_EXTENSION_NOT_ALLOWED')
    })

    it('accepts an optimizable image even with the key born .webp', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'foto.png',
        mimeType: 'image/png',
        size: 64,
      })

      // The check is over `foto.png`; the `.webp` key does not need to be in the
      // list, otherwise every installation that accepts PNG would refuse PNG.
      expect(response.statusCode).toBe(201)
      expect(response.body.file.filename).toMatch(/\.webp$/)
    })

    it('restricts nothing when the list is empty', async () => {
      await setInstanceSetting({ FILE_UPLOAD_ACCEPTED: '' })
      const { cookies } = await createAuthenticatedUser()

      const response = await startUpload(cookies, {
        fileName: 'planilha.ods',
        mimeType: 'application/vnd.oasis.opendocument.spreadsheet',
        size: 64,
      })

      expect(response.statusCode).toBe(201)
    })
  })

  // `backend.md` §5.4: every upload rule has an e2e against the S3 test
  // storage (MinIO), not only against the local driver.
  describe('against the S3 test storage', () => {
    it('refuses an extension outside the allowlist with 422 and no URL', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      await setInstanceSetting({ FILE_UPLOAD_ACCEPTED: 'pdf' })

      const response = await startUpload(cookies, {
        fileName: 'page.html',
        mimeType: 'text/html',
        size: 10,
      })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('FILE_EXTENSION_NOT_ALLOWED')
      expect(response.body.parts).toBeUndefined()
      expect(await stores.storages.collection().countDocuments()).toBe(0)
    })

    it('refuses a size above the cap with 422 and no URL', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      await setInstanceSetting({ FILE_UPLOAD_MAX_SIZE: 1024 })

      const response = await startUpload(cookies, {
        fileName: 'big.pdf',
        mimeType: 'application/pdf',
        size: 2048,
      })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('FILE_TOO_LARGE')
      expect(response.body.parts).toBeUndefined()
      expect(await stores.storages.collection().countDocuments()).toBe(0)
    })

    it('refuses a PUT after the signed URL expired', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      const content = Buffer.from('late')

      // The URL is signed on a clock set past its lifetime, and the PUT runs
      // on the real one: the storage itself has to refuse it.
      vi.useFakeTimers({
        toFake: ['Date'],
        now: Date.now() - (UPLOAD_URL_TTL_SECONDS + 60) * 1000,
      })
      let created: Awaited<ReturnType<typeof startUpload>>
      try {
        created = await startUpload(cookies, {
          fileName: 'late.txt',
          mimeType: 'text/plain',
          size: content.length,
        })
      } finally {
        vi.useRealTimers()
      }
      expect(created.statusCode).toBe(201)

      const put = await putToStorage(
        created.body.parts[0].url,
        content,
        created.body.parts[0].headers,
      )

      expect(put.status).toBe(403)
    })

    it('refuses a PUT whose type or size differs from the signed one', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      const content = Buffer.from('%PDF-1.7 signed')

      const created = await startUpload(cookies, {
        fileName: 'doc.pdf',
        mimeType: 'application/pdf',
        size: content.length,
      })
      const [part] = created.body.parts
      expect(part.headers).toEqual({ 'Content-Type': 'application/pdf' })

      const wrongType = await putToStorage(part.url, content, {
        'Content-Type': 'image/svg+xml',
      })
      expect(wrongType.status).toBe(403)

      const wrongSize = await putToStorage(
        part.url,
        Buffer.concat([content, Buffer.from('more')]),
        part.headers,
      )
      expect(wrongSize.status).toBe(403)

      const signed = await putToStorage(part.url, content, part.headers)
      expect(signed.status).toBe(200)
    })

    it('refuses a multipart part whose size differs from the plan', async () => {
      await allowLargeUploads()
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)

      const created = await startUpload(cookies, {
        fileName: 'big.bin',
        mimeType: 'application/octet-stream',
        size: UPLOAD_PART_SIZE + 10,
      })
      expect(created.body.parts).toHaveLength(2)
      const last = created.body.parts[1]

      const wrongSize = await putToStorage(last.url, randomBytes(11))
      expect(wrongSize.status).toBe(403)

      const planned = await putToStorage(last.url, randomBytes(10))
      expect(planned.status).toBe(200)
    })

    it('exposes ETag to the app origin on the upload response', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)
      const content = Buffer.from('cors')

      const created = await startUpload(cookies, {
        fileName: 'cors.txt',
        mimeType: 'text/plain',
        size: content.length,
      })
      const [part] = created.body.parts

      // The browser reads the part's ETag only when the bucket exposes it to
      // the app origin; without it `complete` is never called
      // (`backend.md` §5.4, upload CORS).
      const put = await putToStorage(part.url, content, {
        ...part.headers,
        Origin: 'http://localhost:5173',
      })

      expect(put.status).toBe(200)
      expect(
        put.headers.get('access-control-expose-headers')?.toLowerCase(),
      ).toContain('etag')
    })

    it('refuses an upload without a session', async () => {
      const { cookies } = await createAuthenticatedUser()
      await useS3TestStorage(cookies)

      const response = await supertest(kernel.server)
        .post('/files')
        .send({ fileName: 'a.pdf', mimeType: 'application/pdf', size: 10 })

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The upload start validation in the API suite (STO-01): zero or
 * fractional size, without name and a fixed name too long.
 */
describe('E2E Files Create validation', () => {
  beforeEach(resetUploadSuite)

  it('refuses zero or fractional size, without name and a long fixed name', async () => {
    const { cookies } = await createAuthenticatedUser()
    const bodies = [
      { fileName: 'z.pdf', mimeType: 'application/pdf', size: 0 },
      { fileName: 'z.pdf', mimeType: 'application/pdf', size: 1.5 },
      { mimeType: 'application/pdf', size: 1 },
      {
        fileName: 'z.pdf',
        mimeType: 'application/pdf',
        size: 1,
        staticName: 'x'.repeat(256),
      },
    ]

    for (const body of bodies) {
      const response = await supertest(kernel.server)
        .post('/files')
        .set('Cookie', cookies)
        .send(body)
      expect(response.statusCode, JSON.stringify(body)).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })
})

/**
 * The brand fixed name in the API suite (STO-04): whoever does not manage the installation
 * does not publish a file as the logo.
 */
describe('E2E Files Create brand name', () => {
  beforeEach(resetUploadSuite)

  it('whoever is not MASTER does not upload a public file with the brand name', async () => {
    await createAuthenticatedUser()
    const member = await createAuthenticatedUserInGroup({
      groupSlug: 'registrado-logo',
      groupName: 'Registrado',
      permissionSlugs: [],
      email: 'registrado-logo@lowcodejs.test',
    })
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    )

    const created = await startUpload(member.cookies, {
      fileName: 'logo.png',
      mimeType: 'image/png',
      size: png.length,
      staticName: 'logo-small',
    })

    if (created.statusCode === 403) return
    const sent = await sendPart(created.body.parts[0].url, png)
    const done = await completeUpload(member.cookies, created.body.file._id, [
      { partNumber: 1, eTag: sent.body.eTag },
    ])
    const key = String(done.body.filename ?? created.body.file.filename)
    const served = await supertest(kernel.server).get(`/storage/${key}`)
    expect(served.statusCode).not.toBe(200)
  })
})
