import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { Env } from '#start/env'
import { kernel } from '#start/kernel'

describe('E2E Instance Discovery Controller', () => {
  describe('GET /.well-known/lowcodejs.json', () => {
    it('announces the MCP at the public server URL, without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/.well-known/lowcodejs.json',
      )

      expect(response.statusCode).toBe(200)
      expect(String(response.body.mcp?.url ?? response.body.mcp)).toContain(
        Env.APP_SERVER_URL,
      )
    })
  })
})

describe('E2E Instance Discovery shape', () => {
  it('names the product, the MCP transport and headers, and the same version as /version', async () => {
    const response = await supertest(kernel.server).get(
      '/.well-known/lowcodejs.json',
    )
    const version = await supertest(kernel.server).get('/version')

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({
      product: 'lowcodejs',
      mcp: { transport: 'http', workspaceHeader: 'X-Workspace' },
    })
    expect(typeof response.body.mcp.auth).toBe('string')
    expect(String(response.body.api).endsWith('/')).toBe(false)
    expect(String(response.body.app).endsWith('/')).toBe(false)
    expect(response.body.version).toEqual({
      commit: version.body.commit,
      buildTime: version.body.buildTime,
    })
  })

  it('answers 404 WORKSPACE_NOT_FOUND for an x-workspace that does not exist', async () => {
    const response = await supertest(kernel.server)
      .get('/.well-known/lowcodejs.json')
      .set('x-workspace', 'nao-existe')

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})
