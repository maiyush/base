import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

describe('E2E Instance Version Controller', () => {
  describe('GET /version', () => {
    it('returns the commit and the build date without a session', async () => {
      const response = await supertest(kernel.server).get('/version')

      expect(response.statusCode).toBe(200)
      expect(response.body).toHaveProperty('commit')
      expect(response.body).toHaveProperty('buildTime')
    })
  })
})

describe('E2E Instance Version shape', () => {
  it('answers exactly buildTime, commit and environment', async () => {
    const response = await supertest(kernel.server).get('/version')

    expect(response.statusCode).toBe(200)
    expect(Object.keys(response.body).sort()).toEqual([
      'buildTime',
      'commit',
      'environment',
    ])
  })

  it('answers 404 WORKSPACE_NOT_FOUND for an x-workspace that does not exist', async () => {
    const response = await supertest(kernel.server)
      .get('/version')
      .set('x-workspace', 'nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})
