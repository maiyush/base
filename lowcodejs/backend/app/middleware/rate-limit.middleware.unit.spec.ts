import rateLimit from '@fastify/rate-limit'
import type { FastifyRequest } from 'fastify'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { RedisContract } from '#services/redis/redis.contract'
import {
  SecurityEventContract,
  type SecurityEvent,
  type SecurityEventDetail,
} from '#services/security-event/security-event.contract'
import { provide } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

/** The three Redis commands the in-flight slot uses, in memory. */
class InMemoryCounters {
  readonly values = new Map<string, number>()

  async incr(key: string): Promise<number> {
    const next = (this.values.get(key) ?? 0) + 1
    this.values.set(key, next)
    return next
  }

  async decr(key: string): Promise<number> {
    const next = (this.values.get(key) ?? 0) - 1
    this.values.set(key, next)
    return next
  }

  async expire(): Promise<number> {
    return 1
  }
}

/** Records each security event instead of logging it. */
class SecurityEventRecorder extends SecurityEventContract {
  readonly events: Array<{
    event: SecurityEvent
    detail: SecurityEventDetail
  }> = []

  record(
    _request: FastifyRequest,
    event: SecurityEvent,
    detail: SecurityEventDetail = {},
  ): void {
    this.events.push({ event, detail })
  }
}

/**
 * The 429 came out without a trace: a brute force attack on the anonymous routes did not
 * leave a line in the log. `backend.md` §4.10: the block goes to
 * the log with the route and the key, without the e-mail in clear text (§5.5).
 */
describe('RateLimitMiddleware: block log', () => {
  // The real plugin, with the in-memory store: the limiter is the production one, only the
  // counter changes place.
  const recorder = new SecurityEventRecorder()
  const counters = new InMemoryCounters()
  const service = configureServiceTest({
    service: RateLimitMiddleware,
    mocks: [
      provide(SecurityEventContract, recorder),
      provide(RedisContract, { connection: () => counters }),
    ],
  })

  it('logs rule, route and the key hash, without the key in clear text', async () => {
    // `requests: 0`: the first request already exceeds the maximum.
    const hook = service.handle({
      name: 'sign-in-account',
      requests: 0,
      windowSeconds: 60,
      key: () => 'vitima@example.com',
      failClosed: true,
    })

    let refused: unknown = null
    await inRequest(
      { method: 'POST', routeUrl: '/authentication/sign-in' },
      async (request, reply) => {
        try {
          await hook(request, reply)
        } catch (error) {
          refused = error
        }
      },
      async (app) => {
        await app.register(rateLimit, { global: false })
      },
    )

    expect(refused).toMatchObject({ code: 'TOO_MANY_REQUESTS' })

    expect(recorder.events).toHaveLength(1)
    const [recorded] = recorder.events
    expect(recorded?.event).toBe('rate-limit')
    expect(recorded?.detail).toMatchObject({ rule: 'sign-in-account' })
    expect(JSON.stringify(recorded)).not.toContain('vitima@example.com')
  })

  // Penalize read the counter without counting and consumed after
  // the failed response, so parallel attempts all saw the same unspent quota.
  it('penalize lets through only as many attempts in flight as the quota', async () => {
    const hook = service.handle({
      name: 'sign-in-account-burst',
      requests: 2,
      windowSeconds: 60,
      key: () => 'alvo@example.com',
      penalize: true,
      failClosed: true,
    })

    const outcomes: Array<string> = []
    await inRequest(
      { method: 'POST', routeUrl: '/authentication/sign-in' },
      async (request, reply) => {
        // Three attempts of the same key while none of them has answered.
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await hook(request, reply)
            outcomes.push('passed')
          } catch (error) {
            outcomes.push(String(Reflect.get(Object(error), 'code')))
          }
        }
      },
      async (app) => {
        await app.register(rateLimit, { global: false })
      },
    )

    expect(outcomes).toEqual(['passed', 'passed', 'TOO_MANY_REQUESTS'])
  })
})
