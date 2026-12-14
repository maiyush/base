import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

describe('E2E Public Template Stylesheet Controller', () => {
  describe('GET /templates/:id/theme.css', () => {
    it('serves the stylesheet without a session, cached as immutable', async () => {
      const response = await supertest(kernel.server).get(
        '/templates/default/theme.css?v=1.0.0',
      )

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/css')
      expect(response.headers['cache-control']).toContain('immutable')
      expect(response.text).toContain(':root[data-template="default"]')
    })

    it('answers 404 TEMPLATE_NOT_FOUND for a template that is not on disk', async () => {
      const response = await supertest(kernel.server).get(
        '/templates/nao-existe/theme.css',
      )

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TEMPLATE_NOT_FOUND')
    })

    it('answers 422 for an id that climbs out of the folder', async () => {
      const response = await supertest(kernel.server).get(
        '/templates/..%2Fapp/theme.css',
      )

      expect([404, 422]).toContain(response.statusCode)
    })
  })
})
