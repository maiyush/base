import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'

describe('E2E Administrator Template List Controller', () => {
  describe('GET /templates', () => {
    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server).get('/templates')

      expect(response.statusCode).toBe(401)
    })

    it('answers 403 to who cannot manage settings', async () => {
      const { cookies } = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/templates')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(403)
    })

    it('lists the catalog for the MASTER, default included', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/templates')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'default',
            previewUrl: '/templates/default/preview',
          }),
        ]),
      )
    })
  })
})
