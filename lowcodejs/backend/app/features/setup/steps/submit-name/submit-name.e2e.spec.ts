import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { resetRateLimit } from '#tests/rate-limit-fixtures'

/**
 * The quota of the wizard routes. The target is `PUT /setup/step/name` because it is
 * blocked before touching any data: without the bootstrap secret the response
 * is 403, and what the test proves is that the rate guard runs **before** it.
 *
 * Against the code prior to this phase the 21st attempt would also pass.
 */
describe('E2E Setup Step Rate Limit', () => {
  beforeEach(async () => {
    await resetRateLimit('setup-step')
  })

  it('must answer 429 on the 21st attempt from the same ip', async () => {
    const attempt = async (): Promise<supertest.Response> =>
      supertest(kernel.server)
        .put('/setup/step/name')
        .send({ SYSTEM_NAME: 'Instalação', LOCALE: 'pt-BR' })

    for (let index = 0; index < 20; index++) {
      expect((await attempt()).statusCode).toBe(403)
    }

    const blocked = await attempt()

    expect(blocked.statusCode).toBe(429)
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
    expect(blocked.headers['retry-after']).toBeDefined()
  })
})
