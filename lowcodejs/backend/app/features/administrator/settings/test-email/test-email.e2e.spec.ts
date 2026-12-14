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

const SMTP = {
  EMAIL_PROVIDER_HOST: '127.0.0.1',
  EMAIL_PROVIDER_PORT: 1,
  EMAIL_PROVIDER_USER: 'u@lowcodejs.test',
}

describe('E2E Setting Test Email Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
    await resetRateLimit('setting-test-email')
  })

  describe('POST /setting/test-email', () => {
    it('422 EMAIL_CONNECTION_FAILED when the SMTP server does not answer', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/setting/test-email')
        .set('Cookie', cookies)
        .send({ ...SMTP, EMAIL_PROVIDER_PASSWORD: 'senha' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('EMAIL_CONNECTION_FAILED')
    })

    it('422 EMAIL_PASSWORD_REQUIRED without a password in the body nor stored', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/setting/test-email')
        .set('Cookie', cookies)
        .send(SMTP)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('EMAIL_PASSWORD_REQUIRED')
    })

    it('422 SECRET_REQUIRED_ON_ENDPOINT_CHANGE: the stored password only goes to the stored host', async () => {
      const { cookies } = await createAuthenticatedUser()
      const saved = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          EMAIL_PROVIDER_HOST: 'smtp.legitimo.com',
          EMAIL_PROVIDER_PORT: 587,
          EMAIL_PROVIDER_USER: 'u@legitimo.com',
          EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
        })
      expect(saved.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .post('/setting/test-email')
        .set('Cookie', cookies)
        .send({ ...SMTP, EMAIL_PROVIDER_HOST: 'smtp.do-atacante.com' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('SECRET_REQUIRED_ON_ENDPOINT_CHANGE')
    })

    it('422 for a body without host', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/setting/test-email')
        .set('Cookie', cookies)
        .send({ EMAIL_PROVIDER_PORT: 587 })

      expect(response.statusCode).toBe(422)
    })

    it('403 for whoever is not MASTER', async () => {
      const registered = await createAuthenticatedUserInGroup({
        groupSlug: ROLE.REGISTERED,
        groupName: 'Registered',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .post('/setting/test-email')
        .set('Cookie', registered.cookies)
        .send(SMTP)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/setting/test-email')
        .send(SMTP)

      expect(response.statusCode).toBe(401)
    })
  })
})
