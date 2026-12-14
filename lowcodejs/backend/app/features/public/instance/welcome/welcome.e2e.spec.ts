import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

describe('E2E Welcome Controller', () => {
  describe('GET /', () => {
    it('redirects to the documentation', async () => {
      const response = await supertest(kernel.server).get('/')

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/documentation')
    })
  })
})

describe('E2E Welcome and unknown routes', () => {
  it('answers 404 WORKSPACE_NOT_FOUND on / for an x-workspace that does not exist', async () => {
    const response = await supertest(kernel.server)
      .get('/')
      .set('x-workspace', 'nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('answers 404 ROUTE_NOT_FOUND for a route that does not exist', async () => {
    const response = await supertest(kernel.server).get('/rota-que-nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROUTE_NOT_FOUND')
  })
})
