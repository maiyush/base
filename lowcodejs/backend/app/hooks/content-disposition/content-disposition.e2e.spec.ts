import { randomBytes } from 'node:crypto'
import { get } from 'node:http'
import type { AddressInfo } from 'node:net'

import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import type { StorageConfigContract } from '#services/storage-config/storage-config.contract'
import StorageConfigService from '#services/storage-config/storage-config.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { fromContainer } from '#tests/di-fixtures'
import { stores } from '#tests/stores-fixtures'
import { PNG_1X1 } from '#tests/upload-fixtures'

/**
 * `GET /storage/*` is not a route: it is the global hook that serves the binary when
 * no route claimed the path. It checked the signature **only** when the
 * query carried one, so anyone with the key read the file -- and since the
 * `content-type` came from the stored mimetype and the default disposition was `inline`,
 * an `.html` executed on the API origin.
 */
const storageConfig = fromContainer<StorageConfigContract>(StorageConfigService)

describe('E2E /storage/:key', () => {
  beforeEach(async () => {
    await resetSuite(
      stores.storages,
      stores.workspaceMembers,
      stores.workspaces,
      stores.settings,
    )

    await stores.settings
      .collection()
      .updateOne(
        { workspace: null },
        { $set: { FILE_UPLOAD_ACCEPTED: 'txt;png' } },
        { upsert: true },
      )
  })

  function pathOf(url: string): string {
    const parsed = new URL(url)
    return `${parsed.pathname}${parsed.search}`
  }

  /** Uploads a single-part file through the real flow and returns the document. */
  async function uploadFile(
    cookies: string[],
    size = 64,
    file: { name: string; type: string; content?: Buffer } = {
      name: 'nota.txt',
      type: 'text/plain',
    },
  ): Promise<{ _id: string; filename: string }> {
    const content = file.content ?? randomBytes(size)

    const created = await supertest(kernel.server)
      .post('/files')
      .set('Cookie', cookies)
      .send({
        fileName: file.name,
        mimeType: file.type,
        size: content.length,
      })

    const sent = await supertest(kernel.server)
      .put(pathOf(created.body.parts[0].url))
      .set('Content-Type', 'application/octet-stream')
      .send(content)

    const completed = await supertest(kernel.server)
      .post(`/files/${created.body.file._id}/complete`)
      .set('Cookie', cookies)
      .send({ parts: [{ partNumber: 1, eTag: sent.body.eTag }] })

    return {
      _id: completed.body._id,
      filename: completed.body.filename,
    }
  }

  /** The signed URL the API itself issues for the file. */
  async function signedPath(
    cookies: string[],
    fileId: string,
  ): Promise<string> {
    const response = await supertest(kernel.server)
      .get(`/files/${fileId}/download`)
      .set('Cookie', cookies)

    return pathOf(response.body.url)
  }

  it('refuses the read without a signature', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies)

    // No cookie on purpose: the hole was serving anyone who had the
    // key, authenticated or not.
    const response = await supertest(kernel.server).get(
      `/storage/${file.filename}`,
    )

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('FORBIDDEN')
    expect(response.body.message).toMatch(/assinatura/i)
  })

  it('serves the signed URL the API itself issued', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies)

    const download = await supertest(kernel.server)
      .get(`/files/${file._id}/download`)
      .set('Cookie', cookies)

    const response = await supertest(kernel.server).get(
      pathOf(download.body.url),
    )

    expect(response.statusCode).toBe(200)
  })

  it('serves the server-generated UUID key with immutable cache', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies)

    const download = await supertest(kernel.server)
      .get(`/files/${file._id}/download`)
      .set('Cookie', cookies)

    const response = await supertest(kernel.server).get(
      pathOf(download.body.url),
    )

    expect(response.statusCode).toBe(200)
    expect(response.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    )
  })

  it('refuses a tampered signature', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies)

    const download = await supertest(kernel.server)
      .get(`/files/${file._id}/download`)
      .set('Cookie', cookies)

    const tampered = pathOf(download.body.url).replace(
      /signature=[0-9a-f]+/,
      'signature='.concat('0'.repeat(64)),
    )

    const response = await supertest(kernel.server).get(tampered)

    expect(response.statusCode).toBe(403)
  })

  it('serves with attachment and nosniff by default', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies)

    const download = await supertest(kernel.server)
      .get(`/files/${file._id}/download`)
      .set('Cookie', cookies)

    const response = await supertest(kernel.server).get(
      pathOf(download.body.url),
    )

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-disposition']).toContain('attachment')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
  })

  it('does not display inline a type outside the image allowlist', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies)

    // `text/plain` is not in the allowlist: asking for `inline` changes nothing, and it is
    // that refusal that prevents `.html` and `.svg` from executing on the API origin.
    // Signed here, with `download=0`: the download route never asks for inline.
    const inline = storageConfig().signedUrl({
      path: `/storage/${file.filename}`,
      query: { download: '0' },
      expiresIn: 900,
    })
    const response = await supertest(kernel.server).get(pathOf(inline))

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-disposition']).toContain('attachment')
  })

  it('a client that closes the connection mid-file does not make the 404 answer again', async () => {
    const { cookies } = await createAuthenticatedUser()
    // Large enough for the stream not to end on the first chunk.
    const file = await uploadFile(cookies, 4 * 1024 * 1024)
    const path = await signedPath(cookies, file._id)

    // The file is served by an `onRequest` on a request whose route is the
    // 404 one. With the connection closed before `finish`, Fastify did not consider the response
    // sent and went on through the cycle until the notFoundHandler, which wrote the
    // headers again: ERR_HTTP_HEADERS_SENT in an unhandled rejection, which
    // vitest flags as a suite error.
    const server = kernel.server
    if (!server.listening) {
      await new Promise<void>((resolve) =>
        server.listen(0, '127.0.0.1', resolve),
      )
    }
    const address = server.address()
    if (address === null || typeof address === 'string') {
      throw new Error('servidor sem porta TCP')
    }
    const { port }: AddressInfo = address

    const status = await new Promise<number>((resolve, reject) => {
      const request = get({ host: '127.0.0.1', port, path }, (response) => {
        response.once('data', () => {
          request.destroy()
          resolve(response.statusCode ?? 0)
        })
      })
      request.on('error', (error) => {
        if (request.destroyed) return
        reject(error)
      })
    })

    // Time for the server to notice the close and the cycle to go on.
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(status).toBe(200)
  })

  it('refuses a key with traversal', async () => {
    const response = await supertest(kernel.server).get(
      '/storage/..%2F..%2Fpackage.json',
    )

    expect(response.statusCode).toBe(400)
  })

  // The cases below came from the API suite (X-02, storage hooks).

  it('POST on /storage is not a route; a malformed or badly encoded key 400', async () => {
    const post = await supertest(kernel.server).post('/storage/qualquer')
    const malformed = [
      '/storage/a/b/c.png',
      '/storage/a//b.png',
      '/storage/%2E%2E%2Fetc%2Fpasswd',
    ]
    const encoded = await supertest(kernel.server).get('/storage/%E0%A4%A')

    expect(`${post.statusCode} ${post.body.code}`).toBe('404 ROUTE_NOT_FOUND')
    for (const path of malformed) {
      const response = await supertest(kernel.server).get(path)
      expect(`${response.statusCode} ${response.body.code}`, path).toBe(
        '400 INVALID_PARAMETERS',
      )
    }
    expect(encoded.statusCode).toBe(400)
  })

  it('an extra parameter and a past expiration invalidate the signature; a file that does not exist 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies)
    const signed = await signedPath(cookies, file._id)

    const extra = await supertest(kernel.server).get(`${signed}&download=0`)
    const expired = await supertest(kernel.server).get(
      pathOf(
        storageConfig().signedUrl({
          path: `/storage/${file.filename}`,
          query: {},
          expiresIn: -60,
        }),
      ),
    )
    const missing = await supertest(kernel.server).get(
      pathOf(
        storageConfig().signedUrl({
          path: `/storage/${'d'.repeat(32)}.png`,
          query: {},
          expiresIn: 600,
        }),
      ),
    )

    expect(extra.statusCode).toBe(403)
    expect(expired.statusCode).toBe(403)
    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 STORAGE_NOT_FOUND',
    )
  })

  it('an image requested with download=0 opens inline with its type', async () => {
    const { cookies } = await createAuthenticatedUser()
    const file = await uploadFile(cookies, 0, {
      name: 'pixel.png',
      type: 'image/png',
      content: PNG_1X1,
    })

    const response = await supertest(kernel.server).get(
      pathOf(
        storageConfig().signedUrl({
          path: `/storage/${file.filename}`,
          query: { download: '0' },
          expiresIn: 600,
        }),
      ),
    )

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('image/png')
    expect(response.headers['content-disposition']).toMatch(/^inline;/)
  })
})
