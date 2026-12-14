import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { RateLimitRule } from '#services/rate-limit/rate-limit.contract'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import { RateLimitFake } from '#services/rate-limit/rate-limit.fake'
import RedisRateLimitService from '#services/rate-limit/rate-limit.service'
import { RedisContract } from '#services/redis/redis.contract'
import { provide } from '#tests/di-fixtures'

/**
 * The attempt counter: fixed window, block applied only once, and the
 * `peek` that does not consume quota (the read half of `penalize`).
 *
 * Against the code before this phase there is nothing to run: there was no
 * limiter at all in the backend.
 */

/**
 * Fake Redis: the commands the service uses, with the TTL in plain sight. The
 * `eval` reproduces the semantics of the `consume` script (that of the real Lua is
 * exercised by the sign-in e2e, against the real Redis).
 */
class FakeRedis {
  readonly values = new Map<string, number>()
  readonly ttls = new Map<string, number>()

  async incr(key: string): Promise<number> {
    const next = (this.values.get(key) ?? 0) + 1
    this.values.set(key, next)
    return next
  }

  async expire(key: string, seconds: number): Promise<number> {
    this.ttls.set(key, seconds)
    return 1
  }

  async ttl(key: string): Promise<number> {
    if (!this.values.has(key)) return -2
    return this.ttls.get(key) ?? -1
  }

  async eval(
    _script: string,
    _keys: number,
    key: string,
    duration: number,
    requests: number,
    block: number,
  ): Promise<[number, number]> {
    const hits = await this.incr(key)
    if (hits === 1) await this.expire(key, duration)
    if (hits === requests + 1) await this.expire(key, block)
    if ((await this.ttl(key)) === -1) await this.expire(key, duration)
    return [hits, await this.ttl(key)]
  }

  async get(key: string): Promise<string | null> {
    const value = this.values.get(key)
    if (value === undefined) return null
    return String(value)
  }

  async del(key: string): Promise<number> {
    this.ttls.delete(key)
    if (!this.values.delete(key)) return 0
    return 1
  }
}

const RULE: RateLimitRule = {
  name: 'sign-in',
  requests: 5,
  durationSeconds: 60,
  blockSeconds: 1200,
}

function makeService(): { service: RedisRateLimitService; redis: FakeRedis } {
  const redis = new FakeRedis()

  // `provide` accepts the partial double without `as`: the service only calls
  // incr/expire/ttl/get/del/eval of the connection.
  const connections = { connection: (): FakeRedis => redis }

  const service = configureServiceTest({
    service: RedisRateLimitService,
    mocks: [provide(RedisContract, connections)],
  })

  return { service, redis }
}

describe('RedisRateLimitService', () => {
  it('allows up to the quota and denies from the next attempt on', async () => {
    const { service } = makeService()

    for (let attempt = 1; attempt <= RULE.requests; attempt++) {
      const verdict = await service.consume(RULE, 'ip_alvo')
      expect(verdict.allowed).toBe(true)
      expect(verdict.remaining).toBe(RULE.requests - attempt)
    }

    const blocked = await service.consume(RULE, 'ip_alvo')
    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
  })

  it('the window is born on the first attempt and the block only comes in on the transition', async () => {
    const { service, redis } = makeService()
    const key = 'ratelimit:sign-in:ip_alvo'

    await service.consume(RULE, 'ip_alvo')
    expect(redis.ttls.get(key)).toBe(RULE.durationSeconds)

    // From the second to the fifth nothing new: a fixed window, not a sliding one.
    for (let attempt = 2; attempt <= RULE.requests; attempt++) {
      await service.consume(RULE, 'ip_alvo')
    }
    expect(redis.ttls.get(key)).toBe(RULE.durationSeconds)

    await service.consume(RULE, 'ip_alvo')
    expect(redis.ttls.get(key)).toBe(RULE.blockSeconds)

    // Insisting does not stretch the block: whoever waits the 20 minutes gets out of it.
    await service.consume(RULE, 'ip_alvo')
    expect(redis.ttls.get(key)).toBe(RULE.blockSeconds)
  })

  it('`peek` reads the quota without consuming it', async () => {
    const { service } = makeService()

    // The verdict is about the attempt arriving (`passadas + 1`, see the
    // `peek`): with the counter at zero it is the first, and `requests - 1` remain
    // — the same `consume` returns when recording it. A hundred `peek`s in a row
    // return the same number because none of them touches the counter.
    for (let attempt = 1; attempt <= 100; attempt++) {
      const verdict = await service.peek(RULE, 'ip_alvo')
      expect(verdict.allowed).toBe(true)
      expect(verdict.remaining).toBe(RULE.requests - 1)
    }
  })

  it('different keys do not share the same quota', async () => {
    const { service } = makeService()

    for (let attempt = 1; attempt <= RULE.requests + 1; attempt++) {
      await service.consume(RULE, 'ip_a')
    }

    expect((await service.consume(RULE, 'ip_a')).allowed).toBe(false)
    expect((await service.consume(RULE, 'ip_b')).allowed).toBe(true)
  })

  it('`reset` gives back the whole quota', async () => {
    const { service } = makeService()

    for (let attempt = 1; attempt <= RULE.requests + 1; attempt++) {
      await service.consume(RULE, 'ip_alvo')
    }
    expect((await service.peek(RULE, 'ip_alvo')).allowed).toBe(false)

    await service.reset(RULE, 'ip_alvo')
    expect((await service.peek(RULE, 'ip_alvo')).allowed).toBe(true)
  })
})

describe('RateLimitFake', () => {
  it('honors the contract: it is a RateLimitContract', () => {
    expect(new RateLimitFake()).toBeInstanceOf(RateLimitContract)
  })

  it('counts like Redis: passes up to the limit and blocks the next', async () => {
    const quota = new RateLimitFake()

    for (let hit = 0; hit < RULE.requests; hit += 1) {
      expect((await quota.consume(RULE, 'k')).allowed).toBe(true)
    }

    expect((await quota.peek(RULE, 'k')).allowed).toBe(false)
    expect((await quota.consume(RULE, 'k')).remaining).toBe(0)
    expect((await quota.peek(RULE, 'outra')).allowed).toBe(true)
    expect(quota.consumed).toHaveLength(RULE.requests + 1)
  })

  it('reset clears the key and exhausted blocks any of them', async () => {
    const quota = new RateLimitFake()
    await quota.consume(RULE, 'k')

    await quota.reset(RULE, 'k')
    expect((await quota.peek(RULE, 'k')).remaining).toBe(RULE.requests - 1)

    quota.exhausted = true
    expect((await quota.consume(RULE, 'nova')).allowed).toBe(false)
  })
})
