import type { Actor } from '@lowcodejs/shared'
import type { FastifyRequest } from 'fastify'
import { describe, expect, it } from 'vitest'

import { LIMITER } from '#start/limiter'
import { actorOf } from '#tests/actor-fixtures'

function request(actor: Actor | null = null): FastifyRequest {
  return Object.assign(Object.create(null), { headers: {}, actor })
}

/**
 * A public table and an open form allow reading record, table and relation without
 * a session (F2-09). Without a quota, a script reads the whole base and holds the tenant's
 * database. The quota is per IP and only counts whoever arrives without a session.
 */
describe('LIMITER.readAnonymous', () => {
  it('counts the read without a session, per IP', () => {
    const guard = LIMITER.readAnonymous
    expect(guard.skip(request())).toBe(false)
    expect(guard.requests).toBeGreaterThan(0)
    expect(guard.windowSeconds).toBeGreaterThan(0)
  })

  it('does not count whoever has a session', () => {
    expect(LIMITER.readAnonymous.skip(request(actorOf('u1')))).toBe(true)
  })
})
