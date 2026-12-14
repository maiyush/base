import { Service } from 'fastify-decorators'

import { RedisContract } from '#services/redis/redis.contract'

import type { RateLimitRule, RateLimitVerdict } from './rate-limit.contract'
import { RateLimitContract } from './rate-limit.contract'

/** ioredis `TTL`: -1 is a key without expiry, -2 is a missing key. */
const NO_TTL = 0

/**
 * INCR + EXPIRE in a single operation.
 *
 * - The window is born with the first attempt and is not renewed by the following ones:
 *   a fixed window, not a sliding one.
 * - The block is applied only on the transition to "exceeded"; reapplying it on each
 *   attempt would leave the key blocked while someone insisted.
 * - A key without TTL (left over from when the commands were separate) gets the
 *   window back, instead of blocking forever.
 *
 * KEYS[1] = key; ARGV = duration, limit, block. Returns { hits, ttl }.
 */
const CONSUME_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if hits == tonumber(ARGV[2]) + 1 then redis.call('EXPIRE', KEYS[1], ARGV[3]) end
if redis.call('TTL', KEYS[1]) == -1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return { hits, redis.call('TTL', KEYS[1]) }
`

@Service()
export default class RedisRateLimitService implements RateLimitContract {
  constructor(private readonly redis: RedisContract) {}

  /**
   * The quota **without** consuming, for the rules with `penalize`.
   *
   * The stored counter counts the attempts that already failed; the one
   * arriving has not gone into it yet. That is why the verdict is computed over
   * `passadas + 1`: it is the position of this attempt in the window, not that of the previous one.
   *
   * Without the `+ 1`, a rule of five let the **sixth** through - `5 <= 5` was
   * true at its entry -, and the block only started at the seventh. Every
   * limiter with `penalize: true` allowed one more than it declared, and in a
   * brute-force control that one extra is the only number that matters.
   */
  async peek(rule: RateLimitRule, key: string): Promise<RateLimitVerdict> {
    const connection = this.redis.connection()
    const redisKey = this.redisKey(rule, key)

    const [raw, ttl] = await Promise.all([
      connection.get(redisKey),
      connection.ttl(redisKey),
    ])

    return this.verdict(rule, Number(raw ?? 0) + 1, ttl)
  }

  async consume(rule: RateLimitRule, key: string): Promise<RateLimitVerdict> {
    const redisKey = this.redisKey(rule, key)

    // A single atomic trip to Redis. It was three commands: a process that fell
    // between INCR and EXPIRE left the key without TTL -- and the account blocked
    // forever.
    const result = await this.redis
      .connection()
      .eval(
        CONSUME_SCRIPT,
        1,
        redisKey,
        rule.durationSeconds,
        rule.requests,
        rule.blockSeconds,
      )
    if (!Array.isArray(result)) {
      throw new Error('Resposta inesperada do script de rate limit')
    }
    const reply: unknown[] = result
    const [hits, ttl] = reply

    return this.verdict(rule, Number(hits), Number(ttl))
  }

  async reset(rule: RateLimitRule, key: string): Promise<void> {
    await this.redis.connection().del(this.redisKey(rule, key))
  }

  private redisKey(rule: RateLimitRule, key: string): string {
    return `ratelimit:${rule.name}:${key}`
  }

  private verdict(
    rule: RateLimitRule,
    hits: number,
    ttl: number,
  ): RateLimitVerdict {
    // A negative `TTL` is a key without expiry or a missing one; in both cases what
    // remains of the window is the whole window.
    let resetSeconds = rule.durationSeconds
    if (ttl > NO_TTL) resetSeconds = ttl

    return {
      allowed: hits <= rule.requests,
      limit: rule.requests,
      remaining: Math.max(0, rule.requests - hits),
      resetSeconds,
    }
  }
}
