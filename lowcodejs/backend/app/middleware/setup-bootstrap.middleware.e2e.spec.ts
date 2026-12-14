import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { seedSetupStep } from '#tests/setup-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The Setup Wizard routes (`SetupBootstrapMiddleware`): with the installation
 * completed they do not even say they exist; before that they require `X-Setup-Secret`.
 * Route: `PUT /setup/step/name`.
 */
describe('SetupBootstrapMiddleware', () => {
  afterEach(async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
  })

  it('404 ROUTE_NOT_FOUND with the installation completed, even with the secret', async () => {
    const { cookies } = await createAuthenticatedUser()
    await seedSetupStep('name', { SETUP_COMPLETED: true })

    const response = await supertest(kernel.server)
      .put('/setup/step/name')
      .set('Cookie', cookies)
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
      .send({ SYSTEM_NAME: 'LowCodeJS' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROUTE_NOT_FOUND')
  })

  it('403 SETUP_SECRET_REQUIRED without the secret', async () => {
    const { cookies } = await createAuthenticatedUser()
    await seedSetupStep('name')

    const response = await supertest(kernel.server)
      .put('/setup/step/name')
      .set('Cookie', cookies)
      .send({ SYSTEM_NAME: 'LowCodeJS' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('SETUP_SECRET_REQUIRED')
  })

  it('403 SETUP_SECRET_REQUIRED with the wrong secret', async () => {
    const { cookies } = await createAuthenticatedUser()
    await seedSetupStep('name')

    const response = await supertest(kernel.server)
      .put('/setup/step/name')
      .set('Cookie', cookies)
      .set('X-Setup-Secret', 'x'.repeat(Env.SETUP_BOOTSTRAP_SECRET.length))
      .send({ SYSTEM_NAME: 'LowCodeJS' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('SETUP_SECRET_REQUIRED')
  })

  it('lets through with the right secret', async () => {
    const { cookies } = await createAuthenticatedUser()
    await seedSetupStep('name')

    const response = await supertest(kernel.server)
      .put('/setup/step/name')
      .set('Cookie', cookies)
      .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
      .send({ SYSTEM_NAME: 'LowCodeJS' })

    expect([403, 404]).not.toContain(response.statusCode)
  })
})

/**
 * Every wizard step, not only `name`: once the installation is complete the
 * whole wizard answers 404, with or without the secret and the session, and
 * the step bucket still runs first.
 */
describe('SetupBootstrapMiddleware on a completed installation', () => {
  const STEPS = [
    {
      method: 'post',
      step: 'admin',
      body: {
        name: 'Outro',
        email: 'outro-master@teste.local',
        password: 'Senha@Forte123',
        confirmPassword: 'Senha@Forte123',
      },
    },
    {
      method: 'put',
      step: 'name',
      body: { SYSTEM_NAME: 'Invasor', LOCALE: 'pt-br' },
    },
    { method: 'put', step: 'database', body: { DATA_DRIVER: 'mongo' } },
    { method: 'put', step: 'storage', body: { STORAGE_DRIVER: 'local' } },
    {
      method: 'put',
      step: 'logos',
      body: { LOGO_SMALL_URL: null, LOGO_LARGE_URL: null },
    },
    {
      method: 'put',
      step: 'upload',
      body: {
        FILE_UPLOAD_MAX_SIZE: 1,
        FILE_UPLOAD_ACCEPTED: 'txt',
        FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 1,
      },
    },
    { method: 'put', step: 'paging', body: { PAGINATION_PER_PAGE: 1 } },
    { method: 'put', step: 'email', body: {} },
  ] as const

  beforeEach(async () => {
    await resetRateLimit('setup-step')
    await seedSetupStep('email', { SETUP_COMPLETED: true })
  })

  afterEach(async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
    await resetRateLimit('setup-step')
  })

  it.each(STEPS)(
    '$method /setup/step/$step answers 404 ROUTE_NOT_FOUND to MASTER with the secret',
    async ({ method, step, body }) => {
      const { cookies } = await createAuthenticatedUser()

      const agent = supertest(kernel.server)
      const response = await agent[method](`/setup/step/${step}`)
        .set('Cookie', cookies)
        .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
        .send(body)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROUTE_NOT_FOUND')
      expect(response.headers['x-ratelimit-limit']).toBe('20')
    },
  )

  it('answers 404 ROUTE_NOT_FOUND without secret and without session', async () => {
    const admin = await supertest(kernel.server)
      .post('/setup/step/admin')
      .send({ name: 'Outro', email: 'outro@teste.local' })
    const email = await supertest(kernel.server)
      .put('/setup/step/email')
      .send({})

    expect(admin.statusCode).toBe(404)
    expect(admin.body.code).toBe('ROUTE_NOT_FOUND')
    expect(email.statusCode).toBe(404)
    expect(email.body.code).toBe('ROUTE_NOT_FOUND')
  })
})

describe('SetupBootstrapMiddleware step quota', () => {
  beforeEach(async () => {
    await resetRateLimit('setup-step')
    await seedSetupStep('email', { SETUP_COMPLETED: true })
  })

  afterEach(async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
    await resetRateLimit('setup-step')
  })

  it('answers the 21st step call in the same minute with 429 and a long retry-after', async () => {
    const statuses: Array<number> = []
    for (let call = 0; call < 20; call++) {
      const response = await supertest(kernel.server)
        .put('/setup/step/email')
        .send({})
      statuses.push(response.statusCode)
    }

    const blocked = await supertest(kernel.server)
      .put('/setup/step/name')
      .send({})

    expect(statuses.every((status) => status === 404)).toBe(true)
    expect(blocked.statusCode).toBe(429)
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(60)
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0')
  })
})
