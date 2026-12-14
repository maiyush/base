import { randomBytes } from 'node:crypto'

import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import {
  allowLargeUploads,
  pathOf,
  resetUploadSuite,
  sendPart,
  startUpload,
  UPLOAD_PART_SIZE,
} from '#tests/upload-fixtures'

/**
 * The quota of the destination of the local driver's pre-signed URLs.
 *
 * The route has no session — what authorizes is the HMAC signature of the URL itself —,
 * so even the refused part needs to spend quota. The test does not send 301
 * parts: it checks that the count exists and moves, which against the code
 * prior to this phase did not happen (there was no header at all).
 */
describe('E2E Receive Part Rate Limit', () => {
  beforeEach(async () => {
    await resetRateLimit('upload-part')
  })

  it('counts each received part and announces the quota in the headers', async () => {
    const attempt = async (): Promise<supertest.Response> =>
      supertest(kernel.server)
        .put('/storage/uploads/upload-inexistente/parts/1')
        .set('Content-Type', 'application/octet-stream')
        .send('conteudo')

    const first = await attempt()
    expect(first.headers['x-ratelimit-limit']).toBe('300')
    expect(first.headers['x-ratelimit-remaining']).toBe('299')

    const second = await attempt()
    expect(second.headers['x-ratelimit-remaining']).toBe('298')
  })
})

describe('E2E Receive Part Controller', () => {
  beforeEach(resetUploadSuite)

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('PUT /storage/uploads/:uploadId/parts/:partNumber', () => {
    it('refuses a part URL with a tampered signature', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 64,
      })

      const tampered = pathOf(created.body.parts[0].url).replace(
        /signature=[0-9a-f]+/,
        'signature='.concat('0'.repeat(64)),
      )

      const sent = await supertest(kernel.server)
        .put(tampered)
        .set('Content-Type', 'application/octet-stream')
        .send(randomBytes(64))

      expect(sent.statusCode).toBe(403)
      expect(sent.body.code).toBe('FILE_UPLOAD_URL_INVALID')
    })

    it('refuses an expired part URL', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 64,
      })

      // The part URLs are valid for 12h. Only the clock is faked: faking the timers
      // would hang the Mongo driver and supertest itself.
      vi.useFakeTimers({
        toFake: ['Date'],
        now: Date.now() + 13 * 60 * 60 * 1000,
      })

      const sent = await sendPart(created.body.parts[0].url, randomBytes(64))

      expect(sent.statusCode).toBe(403)
      expect(sent.body.code).toBe('FILE_UPLOAD_URL_INVALID')
    })

    it('refuses a part larger or smaller than the signed size', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 64,
      })
      const url = created.body.parts[0].url

      const bigger = await sendPart(url, randomBytes(65))
      expect(bigger.statusCode).toBe(403)
      expect(bigger.body.code).toBe('FILE_UPLOAD_URL_INVALID')

      const smaller = await sendPart(url, randomBytes(63))
      expect(smaller.statusCode).toBe(403)

      const exact = await sendPart(url, randomBytes(64))
      expect(exact.statusCode).toBe(200)
    })

    it('returns with the URL the header the upload must repeat', async () => {
      const { cookies } = await createAuthenticatedUser()

      const created = await startUpload(cookies, {
        fileName: 'nota.txt',
        mimeType: 'text/plain',
        size: 64,
      })

      expect(created.body.parts[0].headers).toEqual({
        'Content-Type': 'application/octet-stream',
      })
    })
  })
})

/**
 * The part URL refusals in the API suite (STO-01): a changed deadline or no
 * signature, uploadId and part number outside the format, a type that is not
 * octet-stream and the ceiling of 300 sends per minute.
 */
describe('E2E Files Receive Part refusals', () => {
  beforeEach(async () => {
    await resetUploadSuite()
    await resetRateLimit('upload-part')
  })

  afterEach(async () => {
    await resetRateLimit('upload-part')
  })

  it('changed deadline, no signature, path format and type', async () => {
    const { cookies } = await createAuthenticatedUser()
    await allowLargeUploads()
    const created = await startUpload(cookies, {
      fileName: 'duas.txt',
      mimeType: 'text/plain',
      size: UPLOAD_PART_SIZE + 10,
    })
    const uploadId = String(created.body.uploadId)
    const url = new URL(created.body.parts[0].url)
    const shifted = new URL(url)
    shifted.searchParams.set(
      'expires',
      String(Number(url.searchParams.get('expires')) + 1),
    )
    const unsigned = new URL(url)
    unsigned.searchParams.delete('signature')
    const upper = `${url.pathname.replace(uploadId, uploadId.toUpperCase())}${url.search}`
    const zero = `${url.pathname.replace(/\/1$/, '/0')}${url.search}`
    const small = Buffer.alloc(10)

    const refused = [
      await sendPart(shifted.toString(), small),
      await sendPart(unsigned.toString(), small),
    ]
    const malformed = [
      await supertest(kernel.server)
        .put(upper)
        .set('Content-Type', 'application/octet-stream')
        .send(small),
      await supertest(kernel.server)
        .put(zero)
        .set('Content-Type', 'application/octet-stream')
        .send(small),
    ]
    const wrongType = await supertest(kernel.server)
      .put(pathOf(url.toString()))
      .set('Content-Type', 'text/plain')
      .send('0123456789')

    for (const response of refused) {
      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FILE_UPLOAD_URL_INVALID')
    }
    for (const response of malformed) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
    expect(wrongType.statusCode).toBe(415)
  })

  it('the 301st send in the same minute answers 429 with Retry-After', async () => {
    const { cookies } = await createAuthenticatedUser()
    const created = await startUpload(cookies, {
      fileName: 'limite.txt',
      mimeType: 'text/plain',
      size: 10,
    })
    const url = new URL(created.body.parts[0].url)
    url.searchParams.set('signature', 'x'.repeat(10))
    let last = await sendPart(url.toString(), Buffer.alloc(1))
    for (let sent = 1; sent < 301 && last.statusCode !== 429; sent += 1)
      last = await sendPart(url.toString(), Buffer.alloc(1))

    expect(last.statusCode).toBe(429)
    expect(last.body.code).toBe('TOO_MANY_REQUESTS')
    expect(last.headers['retry-after']).toBeDefined()
  }, 60_000)
})
