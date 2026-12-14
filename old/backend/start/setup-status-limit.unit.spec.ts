import type { FastifyRequest } from 'fastify'
import { describe, expect, it } from 'vitest'

import { LIMITER } from '#start/limiter'

function request(headers: Record<string, string>): FastifyRequest {
  return Object.assign(Object.create(null), { headers })
}

/**
 * `GET /setup/status` is anonymous and answers differently when the bootstrap
 * secret matches: it was an oracle without a quota. The quota only counts whoever tries a
 * secret; the frontend, which queries the route without the header to decide between
 * wizard and login, spends nothing.
 */
describe('LIMITER.setupStatus', () => {
  it('counts whoever brings the secret header', () => {
    const guard = LIMITER.setupStatus
    expect(guard.skip(request({ 'x-setup-secret': 'chute' }))).toBe(false)
    expect(guard.requests).toBeGreaterThan(0)
  })

  it('does not count the query without a secret', () => {
    expect(LIMITER.setupStatus.skip(request({}))).toBe(true)
  })
})
