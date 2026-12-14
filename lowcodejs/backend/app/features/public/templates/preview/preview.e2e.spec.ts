import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

describe('E2E Public Template Preview Controller', () => {
  describe('GET /templates/:id/preview', () => {
    it('serves the preview image without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/templates/default/preview',
      )

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('image/webp')
    })

    it('answers 404 for an unknown template', async () => {
      const response = await supertest(kernel.server).get(
        '/templates/nao-existe/preview',
      )

      expect(response.statusCode).toBe(404)
    })
  })
})
