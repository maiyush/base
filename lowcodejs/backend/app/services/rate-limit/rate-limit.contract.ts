/**
 * Attempt counter per key, with a window and a block.
 *
 * The store is the Redis the installation already has (`services/redis/`): an in-memory
 * counter does not survive more than one replica, and it is precisely with several
 * replicas that the login quota needs to hold.
 */
export type RateLimitRule = {
  /** First segment of the key; separates one route quota from another. */
  readonly name: string
  /** Attempts allowed within `durationSeconds`. */
  readonly requests: number
  readonly durationSeconds: number
  /**
   * How long the key stays blocked after exceeding the quota. Replaces the
   * rest of the window, and only on the transition: otherwise each new attempt would stretch the
   * block forever and the legitimate account would never get out of it.
   */
  readonly blockSeconds: number
}

export type RateLimitVerdict = {
  readonly allowed: boolean
  readonly limit: number
  readonly remaining: number
  /** Seconds until the window (or the block) resets. Becomes `Retry-After`. */
  readonly resetSeconds: number
}

export abstract class RateLimitContract {
  /**
   * Reads the quota **without** consuming.
   *
   * It is the read half of `penalize`: a successful attempt does not spend
   * quota, so whoever only wants to know whether the key is blocked asks here.
   */
  abstract peek(rule: RateLimitRule, key: string): Promise<RateLimitVerdict>

  /** Consumes one unit and returns the verdict with it already counted. */
  abstract consume(rule: RateLimitRule, key: string): Promise<RateLimitVerdict>

  /** Resets the key count. */
  abstract reset(rule: RateLimitRule, key: string): Promise<void>
}
