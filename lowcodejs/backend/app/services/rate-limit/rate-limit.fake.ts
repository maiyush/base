import type { RateLimitRule, RateLimitVerdict } from './rate-limit.contract'
import { RateLimitContract } from './rate-limit.contract'

/**
 * In-memory quota for unit specs (`domain.md` §10): counts hits per rule and
 * key like the Redis service (`hits <= requests` passes, `peek` answers for
 * the next hit), and keeps each `consume` in `consumed` for the spec to read.
 */
// shortcut: the window never expires and `resetSeconds` is the whole window;
// a spec that needs time passing calls `reset`.
export class RateLimitFake extends RateLimitContract {
  readonly consumed: Array<{ readonly rule: string; readonly key: string }> = []
  /** Every key over its quota, as after a burst the spec need not replay. */
  exhausted = false
  private readonly hits = new Map<string, number>()

  peek(rule: RateLimitRule, key: string): Promise<RateLimitVerdict> {
    return Promise.resolve(this.verdict(rule, this.countOf(rule, key) + 1))
  }

  consume(rule: RateLimitRule, key: string): Promise<RateLimitVerdict> {
    const hits = this.countOf(rule, key) + 1
    this.hits.set(this.keyOf(rule, key), hits)
    this.consumed.push({ rule: rule.name, key })
    return Promise.resolve(this.verdict(rule, hits))
  }

  reset(rule: RateLimitRule, key: string): Promise<void> {
    this.hits.delete(this.keyOf(rule, key))
    return Promise.resolve()
  }

  private countOf(rule: RateLimitRule, key: string): number {
    return this.hits.get(this.keyOf(rule, key)) ?? 0
  }

  private keyOf(rule: RateLimitRule, key: string): string {
    return `${rule.name}:${key}`
  }

  private verdict(rule: RateLimitRule, counted: number): RateLimitVerdict {
    let hits = counted
    if (this.exhausted) hits = rule.requests + 1
    return {
      allowed: hits <= rule.requests,
      limit: rule.requests,
      remaining: Math.max(0, rule.requests - hits),
      resetSeconds: rule.durationSeconds,
    }
  }
}
