import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'

describe('E2E Public Template Font Controller', () => {
  describe('GET /templates/:id/fonts/:file', () => {
    it('answers 404 for a file the manifest does not declare', async () => {
      const response = await supertest(kernel.server).get(
        '/templates/default/fonts/inter.woff2',
      )

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TEMPLATE_NOT_FOUND')
    })

    it('does not serve the manifest or the stylesheet as a font', async () => {
      const manifest = await supertest(kernel.server).get(
        '/templates/default/fonts/template.json',
      )
      const traversal = await supertest(kernel.server).get(
        '/templates/default/fonts/..%2Ftemplate.json',
      )

      expect(manifest.statusCode).toBe(404)
      expect([404, 422]).toContain(traversal.statusCode)
    })
  })
})
