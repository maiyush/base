import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'

/**
 * Quota per rule (`RateLimitMiddleware`): announces limit and remaining in the headers and
 * answers 429 with `retry-after` when it blows. Route: `POST
 * /setting/test-email`, 10 per minute per IP.
 */
describe('RateLimitMiddleware', () => {
  const RULE = 'setting-test-email'
  const body = {
    EMAIL_PROVIDER_HOST: '127.0.0.1',
    EMAIL_PROVIDER_PORT: 1,
    EMAIL_PROVIDER_USER: 'u@lowcodejs.test',
  }

  beforeEach(() => resetRateLimit(RULE))
  afterEach(() => resetRateLimit(RULE))

  it('announces the limit and deducts each request', async () => {
    const { cookies } = await createAuthenticatedUser()

    const first = await supertest(kernel.server)
      .post('/setting/test-email')
      .set('Cookie', cookies)
      .send(body)
    const second = await supertest(kernel.server)
      .post('/setting/test-email')
      .set('Cookie', cookies)
      .send(body)

    expect(first.headers['x-ratelimit-limit']).toBe('10')
    expect(first.headers['x-ratelimit-remaining']).toBe('9')
    expect(second.headers['x-ratelimit-remaining']).toBe('8')
  })

  it('429 TOO_MANY_REQUESTS with retry-after after the quota', async () => {
    const { cookies } = await createAuthenticatedUser()
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await supertest(kernel.server)
        .post('/setting/test-email')
        .set('Cookie', cookies)
        .send(body)
    }

    const response = await supertest(kernel.server)
      .post('/setting/test-email')
      .set('Cookie', cookies)
      .send(body)

    expect(response.statusCode).toBe(429)
    expect(response.body.code).toBe('TOO_MANY_REQUESTS')
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0)
  })
})
