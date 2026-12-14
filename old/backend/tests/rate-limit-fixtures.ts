import { getInstanceByToken } from 'fastify-decorators'

import type { RedisContract } from '#services/redis/redis.contract'
import IoredisService from '#services/redis/redis.service'

/** The container's Redis connection, where quota and refresh records live. */
function redis(): ReturnType<RedisContract['connection']> {
  return getInstanceByToken<RedisContract>(IoredisService).connection()
}

/**
 * The keys that match `pattern`, **without** the connection's namespace: `KEYS`
 * takes the raw pattern and answers raw keys, while every other command
 * prepends the `keyPrefix` (`backend.md` §5.7 item 15).
 */
async function keysOf(pattern: string): Promise<string[]> {
  const connection = redis()
  const prefix = connection.options.keyPrefix ?? ''

  const keys = await connection.keys(`${prefix}${pattern}`)
  return keys.map((key) => key.slice(prefix.length))
}

/**
 * Deletes the quota of a limiter rule.
 *
 * Without this the 20-minute block a test triggers carries over into the
 * next runs of the suite: the count lives in Redis, which is not recreated on
 * each round like the test Mongo.
 */
export async function resetRateLimit(name: string): Promise<void> {
  const connection = redis()

  // The route uses `@fastify/rate-limit`'s `createRateLimit()`, whose store
  // prefixes the key with the route method and url (empty outside a route:
  // `ratelimit:undefinedundefined-<policy>:...`); our own limiter
  // (`RateLimitContract`) writes `ratelimit:<rule>:...`. The pattern covers
  // both.
  const keys = await keysOf(`ratelimit:*${name}:*`)
  if (keys.length > 0) await connection.del(keys)
}

/** Deletes every limiter quota (`setup.e2e.ts` calls it before each test). */
export async function resetAllRateLimits(): Promise<void> {
  const connection = redis()

  const keys = await keysOf('ratelimit:*')
  if (keys.length > 0) await connection.del(keys)
}

/**
 * Ages the first-use record of a refresh, beyond the grace
 * window.
 *
 * `consumeRefreshToken` keeps the instant of the first use and treats a second
 * presentation **within** ten seconds as a race between tabs, not as a
 * copy -- and that is why an immediate replay is accepted on purpose. A test that
 * wants to measure reuse detection needs the second read, and without this it would
 * have to sleep ten seconds.
 *
 * Rewrites only the stamp, and not the rest: the exercised path is still the
 * production one.
 */
export async function ageRefreshFirstUse(
  accountId: string,
  milliseconds = 11_000,
): Promise<void> {
  const connection = redis()

  const keys = await keysOf(`refresh:used:${accountId}:*`)

  for (const key of keys) {
    const current = await connection.get(key)
    if (!current) continue

    await connection.set(key, String(Number(current) - milliseconds), 'KEEPTTL')
  }
}
