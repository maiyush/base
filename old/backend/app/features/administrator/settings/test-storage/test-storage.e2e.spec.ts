import { ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { stores } from '#tests/stores-fixtures'

const S3 = {
  STORAGE_ENDPOINT: 'http://127.0.0.1:1',
  STORAGE_REGION: 'us-east-1',
  STORAGE_BUCKET: 'lowcodejs',
  STORAGE_ACCESS_KEY: 'chave',
  STORAGE_SECRET_KEY: 'segredo',
}

describe('E2E Setting Test Storage Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
    await resetRateLimit('setting-test-storage')
  })

  describe('POST /setting/test-storage', () => {
    it('422 STORAGE_CONNECTION_FAILED for an address that does not answer', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/setting/test-storage')
        .set('Cookie', cookies)
        .send(S3)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('STORAGE_CONNECTION_FAILED')
    })

    it('422 SECRET_REQUIRED_ON_ENDPOINT_CHANGE: the stored secret only goes to the stored address', async () => {
      const { cookies } = await createAuthenticatedUser()
      const saved = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          STORAGE_ENDPOINT: 'https://s3.legitimo.com',
          STORAGE_SECRET_KEY: 'segredo-gravado',
        })
      expect(saved.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .post('/setting/test-storage')
        .set('Cookie', cookies)
        .send({
          STORAGE_ENDPOINT: 'https://s3.do-atacante.com',
          STORAGE_BUCKET: 'lowcodejs',
        })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('SECRET_REQUIRED_ON_ENDPOINT_CHANGE')
    })

    it('422 for a body without bucket', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/setting/test-storage')
        .set('Cookie', cookies)
        .send({ STORAGE_ENDPOINT: 'http://127.0.0.1:1' })

      expect(response.statusCode).toBe(422)
    })

    it('403 for whoever is not MASTER', async () => {
      const registered = await createAuthenticatedUserInGroup({
        groupSlug: ROLE.REGISTERED,
        groupName: 'Registered',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .post('/setting/test-storage')
        .set('Cookie', registered.cookies)
        .send(S3)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/setting/test-storage')
        .send(S3)

      expect(response.statusCode).toBe(401)
    })
  })
})
