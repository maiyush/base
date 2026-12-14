import { createHash } from 'node:crypto'

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { getInstanceByToken, Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import HTTPException from '#exceptions/http.exception'
import I18nService from '#services/i18n/i18n.service'
import { RedisContract } from '#services/redis/redis.contract'
import {
  SECURITY_EVENT,
  SecurityEventContract,
} from '#services/security-event/security-event.contract'

/**
 * A rate guard: it receives the response besides the request, because it writes the
 * `X-RateLimit-*` headers and, in `penalize` mode, needs to know with which status the
 * request ended.
 */
export type RateLimitHook = (
  request: FastifyRequest,
  response: FastifyReply,
) => Promise<void>

/**
 * A named route limiter policy (`start/limiter.ts`). The engine is the
 * `createRateLimit()` of `@fastify/rate-limit`, with the counter in Redis
 * (`backend-fastify.md` §11 item 4; _doc-lib/fastify-plugins.md#@fastify/rate-limit).
 */
export type RateLimitGuard = {
  /** First segment of the key: separates the quota of one policy from that of another. */
  readonly name: string
  /** Attempts allowed within `windowSeconds`. */
  readonly requests: number
  /** Fixed count window; once exceeded, the key stays blocked until it closes. */
  readonly windowSeconds: number
  /**
   * Key suffix. Whoever composes the key with the request **body**
   * registers the guard in `preHandler`, and not in `onRequest`: in `onRequest` the
   * body has not been parsed yet.
   */
  readonly key: (request: FastifyRequest) => string
  /**
   * `penalize`: the quota is read on entry without counting and is only consumed when the
   * attempt **fails** (the doc's login example, `{ increment: false }`).
   * A right login does not spend, so whoever knows the password is never blocked.
   */
  readonly penalize?: boolean
  /**
   * Redis down denies (`true`) or allows (`false`): fail-closed on the
   * authentication routes, fail-open on the others.
   */
  readonly failClosed: boolean
  /**
   * Skips the guard on this request. It serves the route that only needs a quota without
   * a session (anonymous write, `backend.md` §4.10): it runs after the
   * `AuthenticationMiddleware`, which already filled `request.actor`.
   */
  readonly skip?: (request: FastifyRequest) => boolean
}

/**
 * How each policy of `start/limiter.ts` composes the counter key. The
 * methods are static and do not use `this`: the policy keeps the reference
 * (`key: RateLimitKey.ip`).
 */
export class RateLimitKey {
  /**
   * A key per IP. It serves the anonymous route whose input identifies nobody.
   */
  static ip(this: void, request: FastifyRequest): string {
    return request.ip
  }

  /**
   * A key per user: an expensive authenticated route, so one user does not exhaust everyone's
   * quota (`backend.md` §4.10). Without a session it falls back to the IP.
   */
  static user(this: void, request: FastifyRequest): string {
    const subject = request.actor?.id
    if (typeof subject === 'string' && subject.length > 0)
      return `user_${subject}`
    return `ip_${request.ip}`
  }

  /**
   * A key per IP and per table (route `:slug`): the quota of one public form
   * does not consume another's, and one IP does not fill a table.
   */
  static ipAndTable(this: void, request: FastifyRequest): string {
    const params: unknown = request.params

    if (
      params &&
      typeof params === 'object' &&
      'slug' in params &&
      typeof params.slug === 'string'
    ) {
      return `${request.ip}_${params.slug}`
    }

    return `${request.ip}_`
  }

  /**
   * A key per account: the body e-mail, without case or whitespace, and without the IP. It is the
   * "account" half of the login double key (`backend.md` §4.10): a botnet that
   * tests passwords against the same account spends a single quota, wherever it comes from.
   *
   * The e-mail comes from the body, so the guard goes in `preHandler`.
   */
  static email(this: void, request: FastifyRequest): string {
    const body: unknown = request.body

    if (
      body &&
      typeof body === 'object' &&
      'email' in body &&
      typeof body.email === 'string'
    ) {
      return body.email.trim().toLowerCase()
    }

    return ''
  }

  /**
   * `login_${ip}_${email}` from the AdonisJS doc: if the attacker sweeps e-mails,
   * each pair spends its own quota and their IP piles up in all of them — without an
   * attempt against the victim consuming **their** quota.
   *
   * The e-mail comes from the body, so the guard that uses this key goes in
   * `preHandler`: in `onRequest` the body does not exist yet.
   */
  static ipAndEmail(this: void, request: FastifyRequest): string {
    const body: unknown = request.body

    if (
      body &&
      typeof body === 'object' &&
      'email' in body &&
      typeof body.email === 'string'
    ) {
      return `${request.ip}_${body.email.trim().toLowerCase()}`
    }

    return `${request.ip}_`
  }
}

type RateLimitCheck = ReturnType<FastifyInstance['createRateLimit']>
type RateLimitStatus = Awaited<ReturnType<RateLimitCheck>>
/** The status of a key the limiter counts (not on the allow list). */
type CountedStatus = Extract<RateLimitStatus, { isAllowed: false }>

/**
 * The route guard over the `createRateLimit()` of `@fastify/rate-limit`, the way
 * the doc gives to limit inside the handler ("Manual Rate Limit"), with the
 * counter in the Redis registered in the kernel. It writes the `X-RateLimit-*` headers
 * and, in `penalize` mode, reads the quota with `{ increment: false }` and only consumes
 * when the request fails (the doc's own login example).
 * _doc-lib/fastify-plugins.md#@fastify/rate-limit
 * https://raw.githubusercontent.com/fastify/fastify-rate-limit/HEAD/README.md
 */
@Service()
export class RateLimitMiddleware {
  private readonly checks = new Map<string, RateLimitCheck>()

  constructor(
    private readonly securityEvent: SecurityEventContract,
    private readonly redis: RedisContract,
    private readonly i18n: I18nService,
  ) {}

  handle(guard: RateLimitGuard): RateLimitHook {
    return async (request, response): Promise<void> => {
      if (guard.skip?.(request)) return

      const check = this.checkFor(request.server, guard)
      const status = await this.evaluate(check, request, guard)
      if (status.isAllowed) return

      response.header('x-ratelimit-limit', String(status.max))
      response.header('x-ratelimit-remaining', String(status.remaining))
      response.header('x-ratelimit-reset', String(status.ttlInSeconds))

      if (this.blocked(status, guard))
        this.refuse(request, response, guard, status)

      if (!guard.penalize) return

      // Penalize reads the counter without counting and consumes only after a
      // failed response: a burst of parallel attempts all saw the same unspent
      // quota and passed (hundreds of password guesses per window instead of
      // five). Each attempt in flight now holds a slot, taken atomically, and
      // passes only while the counted failures plus the attempts still running
      // fit the quota. A successful login still costs nothing.
      const slot = await this.reserveSlot(guard, request, status.remaining)
      if (!slot) this.refuse(request, response, guard, status)
      this.penalizeOnFailure(check, request, response, slot)
    }
  }

  /** The 429, with its security event. */
  private refuse(
    request: FastifyRequest,
    response: FastifyReply,
    guard: RateLimitGuard,
    status: CountedStatus,
  ): never {
    const t = this.i18n.translator(request.locale)
    response.header('retry-after', String(status.ttlInSeconds))

    // A 429 spike is an attack signal (`backend.md` §4.10). The key may be
    // the victim's e-mail: only the hash goes to the log (§5.5).
    this.securityEvent.record(request, SECURITY_EVENT.RATE_LIMIT, {
      rule: guard.name,
      keyHash: createHash('sha256')
        .update(guard.key(request))
        .digest('hex')
        .slice(0, 16),
      retryAfter: status.ttlInSeconds,
    })

    throw HTTPException.TooManyRequests(
      t('http.too_many_requests'),
      'TOO_MANY_REQUESTS',
    )
  }

  /**
   * Takes one in-flight slot for the key (`INCR`, atomic) and keeps it while
   * the slots in use fit what is left of the quota; otherwise gives it back.
   * The key is the Redis key to release, or `null` when refused. Redis down:
   * fail-closed refuses (503), fail-open lets the attempt through without a
   * slot, as the counter itself does.
   */
  private async reserveSlot(
    guard: RateLimitGuard,
    request: FastifyRequest,
    remaining: number,
  ): Promise<string | null> {
    const t = this.i18n.translator(request.locale)
    const key = `ratelimit:inflight-${guard.name}:${guard.key(request)}`
    try {
      const redis = this.redis.connection()
      const inFlight = await redis.incr(key)
      // Safety net: a slot whose response never ended expires with the window.
      await redis.expire(key, guard.windowSeconds)
      if (inFlight <= remaining) return key
      await redis.decr(key)
      return null
    } catch (error) {
      logger.error(
        { err: error },
        '[middlewares > rate-limit][in-flight][error]:',
      )
      if (!guard.failClosed) return ''
      throw HTTPException.ServiceUnavailable(
        t('http.rate_limiter_unavailable'),
        'RATE_LIMITER_UNAVAILABLE',
      )
    }
  }

  /** Gives the in-flight slot back; never throws (the response is gone). */
  private async releaseSlot(key: string): Promise<void> {
    if (!key) return
    try {
      await this.redis.connection().decr(key)
    } catch (error) {
      logger.error(
        { err: error },
        '[middlewares > rate-limit][in-flight][error]:',
      )
    }
  }

  /**
   * One limiter per policy, created on first use: the key carries the policy
   * name, so two routes that cite the same policy share the bucket. In
   * Redis the key comes out `ratelimit:undefinedundefined-<policy>:<key>`: outside
   * a route the plugin store prefixes empty method and url
   * (`store/RedisStore.js`, `child`). It is only the name; the count is the same.
   */
  private checkFor(
    server: FastifyInstance,
    guard: RateLimitGuard,
  ): RateLimitCheck {
    const cached = this.checks.get(guard.name)
    if (cached) return cached

    const check = server.createRateLimit({
      max: guard.requests,
      timeWindow: guard.windowSeconds * 1000,
      keyGenerator: (request) => `${guard.name}:${guard.key(request)}`,
      skipOnError: !guard.failClosed,
    })
    this.checks.set(guard.name, check)
    return check
  }

  /**
   * In `penalize` the read does not count, and the exhausted quota is `remaining` zero: the
   * failed `requests` have already happened. Counting, the plugin marks `isExceeded`
   * when the counter passes the maximum.
   */
  private blocked(status: RateLimitStatus, guard: RateLimitGuard): boolean {
    if (status.isAllowed) return false
    if (guard.penalize) return status.remaining === 0
    return status.isExceeded
  }

  private async evaluate(
    check: RateLimitCheck,
    request: FastifyRequest,
    guard: RateLimitGuard,
  ): Promise<RateLimitStatus> {
    const t = this.i18n.translator(request.locale)
    try {
      if (guard.penalize) return await check(request, { increment: false })
      return await check(request)
    } catch (error) {
      // It only gets here with `failClosed`: on fail-open the plugin swallows the error
      // of the store (`skipOnError`) and returns the full quota.
      logger.error({ err: error }, '[middlewares > rate-limit][error]:')
      throw HTTPException.ServiceUnavailable(
        t('http.rate_limiter_unavailable'),
        'RATE_LIMITER_UNAVAILABLE',
      )
    }
  }

  /**
   * The quota is only consumed if the response goes out with an attempt error (not 409
   * nor 422). The hook is the socket `finish` because the guard runs in the
   * route's `onRequest`/`preHandler` and has nowhere to register an
   * `onResponse`.
   *
   * No `await` on purpose: the client has already received the response, and a failure to
   * count cannot become an ownerless exception in the process.
   */
  private penalizeOnFailure(
    check: RateLimitCheck,
    request: FastifyRequest,
    response: FastifyReply,
    slot: string,
  ): void {
    let settled = false
    // The failure is counted before the slot is given back, so no attempt
    // slips in between the two.
    const settle = (failed: boolean): void => {
      if (settled) return
      settled = true
      void this.settle(check, request, failed, slot)
    }

    response.raw.on('finish', () => {
      const status = response.raw.statusCode
      // 409 and 422 are not a wrong attempt: the login 409 comes out with the right
      // password (account limit) and the 422 did not even get to check the credential.
      settle(status >= 400 && status !== 409 && status !== 422)
    })
    // Connection dropped before the response ended: the slot still goes back.
    response.raw.on('close', () => settle(false))
  }

  /** A background fire: the `try/catch` owns the failure, and never throws. */
  private async settle(
    check: RateLimitCheck,
    request: FastifyRequest,
    failed: boolean,
    slot: string,
  ): Promise<void> {
    try {
      if (failed) await check(request)
    } catch (error) {
      logger.error(
        { err: error },
        '[middlewares > rate-limit][penalize][error]:',
      )
    }
    await this.releaseSlot(slot)
  }

  /**
   * Adapter for the route decorator: `onRequest: [...]` is evaluated when the
   * class is decorated, before any instance exists to inject into, so the
   * instance is resolved here, on the call (`backend-fastify.md` §1).
   */
  static hook(guard: RateLimitGuard): RateLimitHook {
    return getInstanceByToken(RateLimitMiddleware).handle(guard)
  }
}
