import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { onePagePdf, PNG_1X1 } from '#tests/upload-fixtures'

/**
 * `POST /chat/upload`: the chat attachment becomes a data URI (image) or text (PDF)
 * for the LLM. No spec until now. No database involved — only the multipart, the
 * type and the size ceiling.
 */
describe('E2E Chat Upload Controller', () => {
  beforeEach(async () => {
    await resetSuite()
  })

  it('an image comes back as a base64 data URI', async () => {
    const { cookies } = await createAuthenticatedUser()
    const response = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .attach('file', PNG_1X1, { filename: 'p.png', contentType: 'image/png' })
    expect(response.statusCode).toBe(200)
    expect(response.body.type).toBe('image')
    expect(response.body.data_uri).toMatch(/^data:image\/png;base64,/)
  })

  it('a type outside the list is 400; without a session is 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const unsupported = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .attach('file', Buffer.from('a,b'), {
        filename: 'x.csv',
        contentType: 'text/csv',
      })
    expect(unsupported.statusCode).toBe(400)
    expect(unsupported.body.code).toBe('CHAT_FILE_TYPE_UNSUPPORTED')

    const anonymous = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Origin', 'http://localhost:5173')
      .attach('file', PNG_1X1, { filename: 'p.png', contentType: 'image/png' })
    expect(anonymous.statusCode).toBe(401)
  })

  /** The chat socket requires MANAGE_CHAT; the upload did not. */
  it('without MANAGE_CHAT answers 403', async () => {
    const withoutChat = await createAuthenticatedUserInGroup({
      groupSlug: 'sem-chat',
      groupName: 'Sem chat',
      permissionSlugs: [],
      email: 'sem-chat@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', withoutChat.cookies)
      .set('Origin', 'http://localhost:5173')
      .attach('file', PNG_1X1, { filename: 'p.png', contentType: 'image/png' })

    expect(response.statusCode).toBe(403)
  })

  it('above 20 MB refuses without reading the whole file', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', cookies)
      .set('Origin', 'http://localhost:5173')
      .attach('file', Buffer.alloc(21 * 1024 * 1024), {
        filename: 'grande.png',
        contentType: 'image/png',
      })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('CHAT_FILE_TOO_LARGE')
  })
})

/**
 * The assistant attachment in the API suite (CHAT-01): the PDF becomes text with the
 * number of pages and nothing is stored in the storage; without a file, a corrupted
 * PDF, a body that is not multipart, text with a PNG MIME and a foreign
 * origin are refused.
 */
describe('E2E Chat Upload PDF and refusals', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  function upload(
    cookies: string[],
    file: { data: Buffer; name: string; type: string } | null,
    origin = 'http://localhost:5173',
  ): supertest.Test {
    const request = supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', cookies)
      .set('Origin', origin)
    if (!file) return request.field('campo', 'valor')
    return request.attach('file', file.data, {
      filename: file.name,
      contentType: file.type,
    })
  }

  it('the PDF becomes text with the number of pages and nothing is stored', async () => {
    const { cookies } = await createAuthenticatedUser()

    const pdf = await upload(cookies, {
      data: onePagePdf('Ola LowCodeJS'),
      name: 'documento.pdf',
      type: 'application/pdf',
    })

    expect(pdf.statusCode).toBe(200)
    expect(pdf.body).toMatchObject({
      type: 'pdf',
      filename: 'documento.pdf',
      page_count: 1,
    })
    expect(String(pdf.body.extracted_text)).toContain('Ola LowCodeJS')
    expect(await stores.storages.collection().countDocuments({})).toBe(0)
  })

  it('without a file, corrupted PDF, JSON, text with a PNG MIME and a foreign origin', async () => {
    const { cookies } = await createAuthenticatedUser()
    const png = {
      data: Buffer.from('<script>alert(1)</script>'),
      name: 'falsa.png',
      type: 'image/png',
    }

    const missing = await upload(cookies, null)
    const broken = await upload(cookies, {
      data: Buffer.from('isto nao e um pdf'),
      name: 'ruim.pdf',
      type: 'application/pdf',
    })
    const json = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', cookies)
      .send({ a: 1 })
    const fakePng = await upload(cookies, png)
    const foreign = await upload(
      cookies,
      { data: PNG_1X1, name: 'i.png', type: 'image/png' },
      'https://malicioso.exemplo',
    )

    expect(missing.statusCode).toBe(400)
    expect(missing.body.code).toBe('CHAT_FILE_MISSING')
    expect(broken.statusCode).toBe(400)
    expect(broken.body.code).toBe('CHAT_FILE_PDF_ERROR')
    expect(json.statusCode).toBe(400)
    expect(fakePng.statusCode).toBe(400)
    expect(foreign.statusCode).toBe(403)
  })
})
