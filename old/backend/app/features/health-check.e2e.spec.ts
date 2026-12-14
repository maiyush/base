import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

/**
 * Liveness: anonymous, without a database query and without cache. It is the only route the
 * yardstick leaves outside an action folder (architecture §3); the spec stays beside it.
 */
describe('E2E Health Check Controller', () => {
  describe('GET /health-check', () => {
    it('answers ok without cache', async () => {
      const response = await supertest(kernel.server).get('/health-check')

      expect(response.statusCode).toBe(200)
      expect(response.headers['cache-control']).toBe('no-store')
      expect(response.body).toEqual({ status: 'ok' })
    })
  })
})

describe('E2E Health Check workspace header', () => {
  it('answers 404 WORKSPACE_NOT_FOUND for an x-workspace that does not exist', async () => {
    const response = await supertest(kernel.server)
      .get('/health-check')
      .set('x-workspace', 'nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})
