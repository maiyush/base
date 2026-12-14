import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { Origins } from '#core/origin'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { PNG_1X1 } from '#tests/upload-fixtures'

const EVIL = 'https://malicioso.exemplo'

/**
 * The Origin CSRF guard in the API suite (X-07): a JSON or
 * form-urlencoded write with a foreign Origin is 403; the allowed Origin with a trailing slash
 * is not the allowed one (exact equality); with the cookie and without Origin, only the
 * same-site `Sec-Fetch-Site` proves the page; a GET with a foreign Origin is not
 * a write and does not become a server error.
 */
describe('E2E CSRF Origin', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  function csv(
    cookies: string[],
    slug: string,
    headers: Record<string, string>,
  ): supertest.Test {
    const request = supertest(kernel.server)
      .post(`/tables/${slug}/rows/imports/csv`)
      .set('Cookie', cookies)
    for (const [name, value] of Object.entries(headers))
      request.set(name, value)
    return request.attach('file', Buffer.from('nome\nlinha csrf\n'), {
      filename: 'x.csv',
      contentType: 'text/csv',
    })
  }

  it('JSON and form-urlencoded with a foreign Origin 403; GET with a foreign Origin is not 5xx', async () => {
    const { cookies } = await createAuthenticatedUser()

    const json = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .set('Origin', EVIL)
      .send({ name: 'Cors' })
    const form = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', cookies)
      .set('Origin', EVIL)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('name=x')
    const read = await supertest(kernel.server)
      .get('/health-check')
      .set('Origin', EVIL)

    for (const response of [json, form]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '403 FORBIDDEN',
      )
    }
    expect(read.statusCode).toBeLessThan(500)
  })

  it('the allowed Origin with a trailing slash is not the allowed one', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/chat/upload')
      .set('Cookie', cookies)
      .set('Origin', `${Origins.clientUrl()}/`)
      .attach('file', PNG_1X1, { filename: 'a.png', contentType: 'image/png' })

    expect(`${response.statusCode} ${response.body.code}`).toBe('403 FORBIDDEN')
  })

  it('without Origin and with the cookie, only the same-site Sec-Fetch-Site passes', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Csrf')

    const allowed = await csv(cookies, table.slug, {
      Origin: Origins.clientUrl(),
    })
    const bare = await csv(cookies, table.slug, { Origin: '' })
    const sameSite = await csv(cookies, table.slug, {
      Origin: '',
      'Sec-Fetch-Site': 'same-origin',
    })

    expect(allowed.statusCode).toBeLessThan(300)
    expect(`${bare.statusCode} ${bare.body.code}`).toBe('403 FORBIDDEN')
    expect(sameSite.statusCode).toBeLessThan(300)
  })
})
