import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'

/**
 * `/openapi.json` and `/documentation` describe the whole surface of the
 * API and were served open.
 *
 * The expected answer is 404, and not 403: 403 would confirm there is a document
 * there. Against the old code the first two cases fail -- both routes
 * answered 200 to any visitor.
 */
describe('access to the API reference', () => {
  it('answers 404 on /openapi.json without a session', async () => {
    const response = await supertest(kernel.server).get('/openapi.json')

    expect(response.status).toBe(404)
  })

  it('answers 404 on /documentation without a session', async () => {
    const response = await supertest(kernel.server).get('/documentation')

    expect(response.status).toBe(404)
  })

  /**
   * The guard compared the raw `request.url`, and the router decodes the path
   * before matching the route: the encoded form reached the document without going
   * through it.
   */
  it.each([
    '/openapi%2Ejson',
    '/openapi%2ejson',
    '/%6Fpenapi.json',
    '/%64ocumentation',
    '/documentation%2F',
  ])('answers 404 on %s without a session', async (path) => {
    const response = await supertest(kernel.server).get(path)

    expect(response.statusCode).toBe(404)
  })

  it('serves the document to MASTER', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/openapi.json')
      .set('Cookie', master.cookies)

    expect(response.status).toBe(200)
    expect(response.body.openapi).toBeDefined()
  })
})

describe('access to the API reference by an account without MASTER', () => {
  it.each(['/openapi.json', '/documentation'])(
    'answers 404 on %s to a signed-in account that is not MASTER',
    async (path) => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get(path)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
    },
  )
})
