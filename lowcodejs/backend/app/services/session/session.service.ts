import { randomUUID } from 'node:crypto'

import {
  JWT_TYPE,
  USER_STATUS,
  SESSION_SCOPE,
  UserRoles,
} from '@lowcodejs/shared'
import type { JWTPayload, User, Merge, ValueOf } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { UserRepository } from '#repositories/user/user.repository'
import CookieService from '#services/cookie/cookie.service'
import { DateContract } from '#services/date/date.contract'
import { RedisContract } from '#services/redis/redis.contract'
import { Env } from '#start/env'

export type TokenPair = {
  readonly accessToken: string
  readonly refreshToken: string
}

/**
 * What the issued pair authorizes. Omitted, it is `FULL` — the application usage
 * session, which is the case of every caller except password recovery.
 */
export type CreateTokensOptions = {
  readonly scope?: ValueOf<typeof SESSION_SCOPE>
}

/**
 * A browser account whose refresh token passed verification
 * (`verifyRefreshToken` with the account's own `sub`). The `payload` carries the
 * generation and scope of the stored session.
 */
export type StoredAccount = {
  readonly accountId: string
  readonly refreshToken: string
  readonly payload: JWTPayload
}

/** Maximum simultaneous accounts per browser. */
export const MAX_AUTH_ACCOUNTS = 2

/**
 * `__Host-` prefix when the installation can honor the three requirements
 * the browser demands of it: `Secure`, `Path=/` and **no** `Domain`.
 *
 * What it buys: with `__Host-`, a compromised subdomain (or a neighboring
 * host on a shared provider) cannot overwrite the session
 * cookie — without the prefix, `Set-Cookie: accessToken=...; Domain=.exemplo.org`
 * from any subdomain holds.
 *
 * Outside production there is no `Secure` (dev runs on http), and with `COOKIE_DOMAIN`
 * configured there is `Domain`: in both cases the browser would refuse the
 * prefixed cookie, so the name stays the usual one.
 */
let hostCookiePrefix = '__Host-'
if (!Env.isProduction() || Env.COOKIE_DOMAIN) hostCookiePrefix = ''

export const HOST_COOKIE_PREFIX = hostCookiePrefix

// Cookie names. They stay exported as const because they are also read outside the
// container (kernel, sockets) and at module scope.
export const ACTIVE_ACCOUNT_COOKIE = `${HOST_COOKIE_PREFIX}activeAccountId`
export const ACCESS_TOKEN_COOKIE = `${HOST_COOKIE_PREFIX}accessToken`
export const REFRESH_TOKEN_COOKIE = `${HOST_COOKIE_PREFIX}refreshToken`

const ACCOUNT_SESSIONS_COOKIE = `${HOST_COOKIE_PREFIX}accountSessions`

// The @fastify/cookie `maxAge` is in SECONDS; it becomes the Set-Cookie Max-Age
// attribute, which RFC 6265 defines in seconds. Multiplying by 1000 made the
// access token last ~2.7 years and the refresh ~19 years in the browser: the session
// never expired on the client side and a dead session kept taking one of the
// two MAX_AUTH_ACCOUNTS slots.
// Access in minutes (TASKS 1.19): what leaks from an access (log, proxy, forgotten
// tab) is valid for 15 min, not a day. HTTP renews on 401 and the socket on
// `connect_error` with `AUTHENTICATION_REQUIRED`; the real session is the
// refresh, rotating and revocable.
const ACCESS_MAX_AGE = 60 * 15 // 15 min
const ACCESS_EXPIRES_IN = '15m'
const REFRESH_MAX_AGE = 60 * 60 * 24 * 7 // 7d

/**
 * How long the **same** presentation of a refresh still counts as a race,
 * and not as a copy.
 *
 * The cookie is per origin, not per tab: two tabs with an expired access token
 * renew together and present the same refresh. Without this window the second becomes
 * "reuse", the family is revoked and both tabs drop -- in a flow where
 * nobody did anything wrong.
 *
 * Ten seconds comfortably cover the race (both renewals are born from the same
 * 401, milliseconds apart) and give no useful extra life to a stolen
 * cookie, which is presented outside any renewal by its owner.
 */
const REFRESH_REUSE_GRACE_MS = 10_000

/**
 * User session: token issuing and verification, and the cookies that carry
 * the active and inactive sessions (multi-account). Token and cookie are the same
 * subject and were always used together, so they live in the same service.
 */
@Service()
export default class SessionService {
  constructor(
    private readonly redis: RedisContract,
    private readonly users: UserRepository,
    private readonly cookies: CookieService,
    private readonly date: DateContract,
  ) {}

  // Synchronous underneath: `verify` without a callback returns the payload or throws
  // (github.com/fastify/fastify-jwt, "verify").
  /**
   * Checks RS256 signature and expiry. `jwt.decode` only deserializes and
   * would accept a forged token; never use it to authorize.
   *
   * Returns `null` instead of throwing because the callers treat a missing token and
   * an invalid token through the same 401 path.
   */
  verifyToken(
    request: FastifyRequest,
    token: string,
  ): Promise<JWTPayload | null> {
    try {
      return Promise.resolve(request.server.jwt.verify<JWTPayload>(token))
    } catch {
      // Legitimate: an invalid or expired token is the fact "no session".
      return Promise.resolve(null)
    }
  }

  /**
   * Issues the access (15 min) + refresh (7d) pair, stamped with the requested scope.
   *
   * The scope travels in **both** tokens: without it in the refresh, a recovery
   * session would swap pairs at `/authentication/refresh-token` and come back
   * full — the renewal reissues from the presented refresh, not from the access.
   */
  async createTokens(
    user: Merge<
      Pick<User, '_id' | 'email' | 'group' | 'locale'>,
      { sessionVersion?: number }
    >,
    response: FastifyReply,
    options: CreateTokensOptions = {},
  ): Promise<TokenPair> {
    const role = UserRoles.resolve(user)

    const sub = user._id.toString()

    // Whoever does not ask for a scope is issuing the application usage session; only
    // password recovery asks for something else.
    const scope = options.scope ?? SESSION_SCOPE.FULL

    const jwt: JWTPayload = {
      sub,
      email: user.email,
      role,
      type: JWT_TYPE.ACCESS,
      scope,
      sessionVersion: user.sessionVersion ?? 0,
      // The account language in the claims (`backend-fastify.md` §4.3, §12).
      locale: user.locale,
      // Access identity for the revocation on sign-out (`revokeActiveSession`).
      jti: randomUUID(),
    }

    const accessToken = await response.jwtSign(jwt, {
      sub,
      expiresIn: ACCESS_EXPIRES_IN,
    })
    const refreshToken = await response.jwtSign(
      {
        sub,
        type: JWT_TYPE.REFRESH,
        // The scope here too: the renewal reissues from the refresh, and without
        // the stamp on it the recovery session would come out full on the other side.
        scope,
        // Without the generation here, an old refresh would swap for a new access and
        // get around the revocation.
        sessionVersion: user.sessionVersion ?? 0,
        // Own identity of each issued refresh. Without it two refreshes of the
        // same user issued in the same second come out **byte for byte equal**
        // (the JWT `iat` has second resolution), and "rotating" would
        // swap nothing — nor would there be anything to mark as spent.
        jti: randomUUID(),
      },
      { sub, expiresIn: '7d' },
    )

    return { accessToken, refreshToken }
  }

  /** Last value of the cookie in the header; the browser may send it repeated. */
  extractLastCookieValue(
    cookieHeader: string | undefined,
    name: string,
  ): string | undefined {
    return this.cookies.lastValue(cookieHeader, name)
  }

  getRequestCookie(request: FastifyRequest, name: string): string | undefined {
    return this.cookies.read(request, name)
  }

  /** Id of the active account, or `undefined` to fall back to the token `sub`. */
  getActiveAccountId(request: FastifyRequest): string | undefined {
    const value = this.getRequestCookie(request, ACTIVE_ACCOUNT_COOKIE)?.trim()
    if (value) return value
    return undefined
  }

  /**
   * The token user, if their session is still valid: outside the trash, active and
   * on the current session generation (`sessionVersion`) — changing the password or
   * deactivating the account brings down what was already issued.
   *
   * Returns the user, not a boolean, because both entry doors
   * need the same document right after; loading it twice would be one more
   * query on every authenticated request. Both wrote the check
   * on their own, byte for byte equal.
   */
  async currentSessionUser(payload: JWTPayload): Promise<User | null> {
    const user = await this.users.findActiveView(payload.sub)

    if (!user) return null
    if (user.status !== USER_STATUS.ACTIVE) return null
    if (!this.isCurrentGeneration(user, payload)) return null
    if (await this.isAccessRevoked(payload)) return null

    return user
  }

  /**
   * The session user of the `accessToken` cookie: signature and expiry
   * (`verifyToken`), ACCESS type and `currentSessionUser`. `null` on any
   * failure, including an absent cookie. It is the read of the global hooks, which run
   * before the route middleware and treat an invalid session as anonymous.
   */
  async userFromAccessCookie(request: FastifyRequest): Promise<User | null> {
    const accessToken = this.getRequestCookie(request, ACCESS_TOKEN_COOKIE)
    if (!accessToken) return null

    // `verifyToken` checks signature and expiry; `decode` would accept a forged one.
    const decoded = await this.verifyToken(request, accessToken)
    if (!decoded || decoded.type !== JWT_TYPE.ACCESS) return null

    return this.currentSessionUser(decoded)
  }

  /**
   * Revokes only the token pair of the active account of **this** browser (sign-out).
   * The access goes into a Redis list until it expires and `currentSessionUser`
   * refuses it; the sessions of the same account on other devices stay valid.
   */
  async revokeActiveSession(request: FastifyRequest): Promise<void> {
    const redis = this.redis.connection()

    const accessToken = this.getRequestCookie(request, ACCESS_TOKEN_COOKIE)
    const access = accessToken && (await this.verifyToken(request, accessToken))
    if (access && access.type === JWT_TYPE.ACCESS && access.jti) {
      // The mark lives what remains of the token, and never less than a current
      // access: the 24 h access issued before the switch to minutes would become
      // valid again when the 15 min mark vanished.
      const remaining =
        (access.exp ?? 0) - Math.floor(this.date.now().getTime() / 1000)
      await redis.set(
        `access:revoked:${access.sub}:${access.jti}`,
        '1',
        'EX',
        Math.max(ACCESS_MAX_AGE, remaining),
      )
    }

    // The refresh becomes "already used" with instant 0: presenting it again falls outside the
    // race window and brings down the family, like a leaked copy.
    const refreshToken = this.getRequestCookie(request, REFRESH_TOKEN_COOKIE)
    const refresh =
      refreshToken && (await this.verifyRefreshToken(request, refreshToken))
    if (refresh) await this.revokeRefreshToken(refresh)
  }

  /**
   * Marks one refresh token as spent, as the sign-out does with the active
   * one: presenting it again (refresh, switch-account, sign-out promotion)
   * reads as reuse and drops the account's token family.
   */
  async revokeRefreshToken(payload: JWTPayload): Promise<void> {
    if (!payload.jti) return

    await this.redis
      .connection()
      .set(
        `refresh:used:${payload.sub}:${payload.jti}`,
        '0',
        'EX',
        REFRESH_MAX_AGE,
      )
  }

  private async isAccessRevoked(payload: JWTPayload): Promise<boolean> {
    if (payload.type !== JWT_TYPE.ACCESS || !payload.jti) return false
    const hit = await this.redis
      .connection()
      .exists(`access:revoked:${payload.sub}:${payload.jti}`)
    return hit > 0
  }

  /**
   * The refresh token that is valid to renew or switch accounts: signature and
   * expiry (`verifyToken`), `REFRESH` type and, when `expectedSub` comes, the
   * `sub` equal to it -- the account the cookie says the token is.
   *
   * It was the same condition written by hand in `accounts`, `switch-account`,
   * `sign-out` and `refresh-token`. Returns `null` on any failure, for the same
   * reason as `verifyToken`.
   */
  async verifyRefreshToken(
    request: FastifyRequest,
    token: string,
    expectedSub?: string,
  ): Promise<JWTPayload | null> {
    const decoded = await this.verifyToken(request, token)

    if (!decoded) return null
    if (decoded.type !== JWT_TYPE.REFRESH) return null
    if (expectedSub !== undefined && decoded.sub !== expectedSub) return null

    return decoded
  }

  /**
   * The token was issued on the current session generation of the user
   * (`sessionVersion`). Changing the password, deactivating or removing the account raises the
   * generation and brings down everything already issued; absent on both sides
   * counts as 0.
   */
  isCurrentGeneration(
    user: Pick<User, 'sessionVersion'>,
    payload: Pick<JWTPayload, 'sessionVersion'>,
  ): boolean {
    return (user.sessionVersion ?? 0) === (payload.sessionVersion ?? 0)
  }

  /** Sessoes inativas: mapa `accountId -> refreshToken`. Parse defensivo. */
  readAccountSessions(request: FastifyRequest): Record<string, string> {
    const raw = this.getRequestCookie(request, ACCOUNT_SESSIONS_COOKIE)
    if (!raw) return {}

    try {
      const parsed: unknown = JSON.parse(decodeURIComponent(raw))
      if (!parsed || typeof parsed !== 'object') return {}

      // The cookie is written by the client, and each entry becomes a JWT
      // verification and a query further on. The legitimate browser keeps at most
      // `MAX_AUTH_ACCOUNTS` accounts; what goes beyond that is not read.
      const sessions: Record<string, string> = {}
      for (const [accountId, token] of Object.entries(parsed)) {
        if (Object.keys(sessions).length >= MAX_AUTH_ACCOUNTS) break
        if (typeof token === 'string' && token) sessions[accountId] = token
      }
      return sessions
    } catch {
      // A corrupted cookie becomes an empty map instead of bringing down the request.
      return {}
    }
  }

  /**
   * All browser accounts, `accountId -> refreshToken`: the active one (by the
   * refresh cookie) first and the inactive ones after, without repeating.
   */
  readAllAccountSessions(request: FastifyRequest): Record<string, string> {
    const sessions: Record<string, string> = {}

    const activeId = this.getActiveAccountId(request)
    const activeRefreshToken = this.getRequestCookie(
      request,
      REFRESH_TOKEN_COOKIE,
    )
    if (activeId && activeRefreshToken) sessions[activeId] = activeRefreshToken

    for (const [accountId, refreshToken] of Object.entries(
      this.readAccountSessions(request),
    )) {
      if (!(accountId in sessions)) sessions[accountId] = refreshToken
    }

    return sessions
  }

  /**
   * The sessions whose refresh token is valid for the account itself, in map order.
   * Those that fail vanish from the list: the caller prunes the cookie with what remained.
   */
  async verifyAccountSessions(
    request: FastifyRequest,
    sessions: Record<string, string>,
  ): Promise<Array<StoredAccount>> {
    const accounts: Array<StoredAccount> = []

    for (const [accountId, refreshToken] of Object.entries(sessions)) {
      const payload = await this.verifyRefreshToken(
        request,
        refreshToken,
        accountId,
      )
      if (payload) accounts.push({ accountId, refreshToken, payload })
    }

    return accounts
  }

  /** Ids of all accounts known to the browser (active + inactive). */
  listAccountIds(request: FastifyRequest): string[] {
    const accountIds = new Set<string>()

    const activeAccountId = this.getActiveAccountId(request)
    if (activeAccountId) accountIds.add(activeAccountId)

    for (const accountId of Object.keys(this.readAccountSessions(request))) {
      accountIds.add(accountId)
    }

    return Array.from(accountIds)
  }

  /**
   * Which of the device accounts is active.
   *
   * `httpOnly` like all the others. It was born readable by JavaScript, and the value
   * did not justify the exception: whoever needs the active account id is the client, and
   * it receives it **in the response** of `/accounts` and of sign-in — not by reading
   * `document.cookie`. One more readable cookie is more XSS surface with
   * nothing in return.
   */
  private setActiveAccountCookie(
    response: FastifyReply,
    accountId: string,
  ): void {
    this.cookies.write(
      response,
      ACTIVE_ACCOUNT_COOKIE,
      accountId,
      REFRESH_MAX_AGE,
    )
  }

  private clearActiveAccountCookie(response: FastifyReply): void {
    this.cookies.clear(response, ACTIVE_ACCOUNT_COOKIE)
  }

  private writeAccountSessions(
    response: FastifyReply,
    sessions: Record<string, string>,
  ): void {
    if (Object.keys(sessions).length === 0) {
      this.clearAccountSessions(response)
      return
    }

    this.cookies.write(
      response,
      ACCOUNT_SESSIONS_COOKIE,
      JSON.stringify(sessions),
      REFRESH_MAX_AGE,
    )
  }

  private clearAccountSessions(response: FastifyReply): void {
    this.cookies.clear(response, ACCOUNT_SESSIONS_COOKIE)
  }

  private setCookieTokens(response: FastifyReply, tokens: TokenPair): void {
    this.cookies.write(
      response,
      ACCESS_TOKEN_COOKIE,
      tokens.accessToken,
      ACCESS_MAX_AGE,
    )
    this.cookies.write(
      response,
      REFRESH_TOKEN_COOKIE,
      tokens.refreshToken,
      REFRESH_MAX_AGE,
    )
  }

  private clearCookieTokens(response: FastifyReply): void {
    this.cookies.clear(response, ACCESS_TOKEN_COOKIE)
    this.cookies.clear(response, REFRESH_TOKEN_COOKIE)
  }

  /**
   * Promotes an account to active **without** looking at what was there before: writes the token
   * pair and marks the id. It is the transition of whoever arrives alone — magic link,
   * code, refresh, creation of the first MASTER.
   *
   * The primitives it composes (`setCookieTokens`, `setActiveAccountCookie`)
   * are private: while the three were public side by side, forgetting one
   * half left a ghost session taking one of the two slots of
   * `MAX_AUTH_ACCOUNTS`.
   */
  setActiveSession(
    response: FastifyReply,
    accountId: string,
    tokens: TokenPair,
  ): void {
    this.setCookieTokens(response, tokens)
    this.setActiveAccountCookie(response, accountId)
  }

  /**
   * Enters an account **preserving** the one that was active, which becomes inactive.
   *
   * It is the transition of logging in with another account already open, of switching accounts and of the
   * promotion after leaving one: the three controllers built the same sequence by
   * hand (read the map, move the active one into it, remove the target, write,
   * activate), and each copy decided the order on its own.
   */
  enterAccount(input: {
    request: FastifyRequest
    response: FastifyReply
    accountId: string
    tokens: TokenPair
  }): void {
    const sessions = this.readAccountSessions(input.request)
    const currentActiveId = this.getActiveAccountId(input.request)

    // The account that was active becomes inactive, kept by the refresh token that
    // came in the request itself. Without that, entering another account erased the
    // first one silently.
    if (currentActiveId && currentActiveId !== input.accountId) {
      const currentRefreshToken = this.getRequestCookie(
        input.request,
        REFRESH_TOKEN_COOKIE,
      )
      if (currentRefreshToken) sessions[currentActiveId] = currentRefreshToken
    }

    // The target stops being inactive: it is the active one now, and the active one lives in the token
    // cookies, not in the map.
    delete sessions[input.accountId]

    this.writeAccountSessions(input.response, sessions)
    this.setActiveSession(input.response, input.accountId, input.tokens)
  }

  /** Forgets an inactive account — invalid or expired refresh token. */
  dropInactiveAccount(input: {
    request: FastifyRequest
    response: FastifyReply
    accountId: string
  }): void {
    const sessions = this.readAccountSessions(input.request)
    delete sessions[input.accountId]

    this.writeAccountSessions(input.response, sessions)
  }

  /**
   * Rewrites what the browser knows: the inactive sessions that survived
   * the pruning and which account is active (`null` ends the active one).
   */
  syncAccounts(input: {
    response: FastifyReply
    sessions: Record<string, string>
    activeAccountId: string | null
  }): void {
    this.writeAccountSessions(input.response, input.sessions)

    if (input.activeAccountId) {
      this.setActiveAccountCookie(input.response, input.activeAccountId)
      return
    }

    this.clearActiveAccountCookie(input.response)
  }

  /** Signs out of all accounts. */
  clearAllSessions(response: FastifyReply): void {
    this.clearCookieTokens(response)
    this.clearActiveAccountCookie(response)
    this.clearAccountSessions(response)
  }

  /**
   * Marks the refresh as spent and says whether it **was not yet**.
   *
   * `false` means reuse: the token had already been swapped, and whoever presents it
   * now has a copy. It is the only evidence the server can have that
   * the cookie leaked.
   *
   * A refresh issued before `jti` returns `true`: on those there is nothing to compare,
   * and refusing would bring down every session open at the time of the deploy.
   *
   * A second presentation **a few seconds** after the first also returns
   * `true`: the cookie is per origin and not per tab, so two tabs with an expired access
   * token renew together with the same refresh. Without that window the legitimate
   * race was read as theft and brought down both.
   */
  async consumeRefreshToken(payload: JWTPayload): Promise<boolean> {
    if (!payload.jti) return true

    const key = `refresh:used:${payload.sub}:${payload.jti}`
    const now = this.date.now().getTime()

    // `SET ... NX` is the whole operation in one step: whoever writes is the first, and
    // that is why two simultaneous presentations of the same token do not both
    // pass. Reading and then writing would leave exactly that gap.
    //
    // The stored value is the instant of the first use, not a `'1'`: it is what
    // allows telling the race from the copy, right below.
    const written = await this.redis
      .connection()
      .set(key, String(now), 'EX', REFRESH_MAX_AGE, 'NX')

    if (written === 'OK') return true

    // Second presentation. Two possible readings, and treating both as
    // theft brings down legitimate users every day:
    //
    // 1. **Race.** The browser keeps the cookie per origin, not per tab.
    //    Two tabs with an expired access token renew at the same time, each one
    //    presenting the same refresh -- the client `http.ts` dedupes per
    //    tab, and not across tabs. Revoking there logs out both, without anyone having
    //    done anything wrong.
    // 2. **Copy.** The cookie leaked, and the presentation comes later, unrelated
    //    to the owner renewal.
    //
    // The window separates the two by time. Inside it the second presentation
    // is accepted; outside, it falls into the family revocation.
    const firstUse = await this.redis.connection().get(key)
    if (!firstUse) return true

    const elapsed = now - Number(firstUse)

    return elapsed >= 0 && elapsed <= REFRESH_REUSE_GRACE_MS
  }

  /**
   * Brings down **the whole** token family of the account, incrementing the session
   * generation. It is the same lever as the password change; here it is pulled because a
   * refresh was presented twice and there is no way to know which of the two ends
   * is the owner.
   */
  async revokeSessionFamily(accountId: string): Promise<void> {
    await this.users.endSessions(accountId)
  }
}
