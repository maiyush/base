/**
 * The frontend mirror of the backend `HTTPException`: the same body, the same
 * statuses, the same `code`s.
 *
 * It exists because `fetch` only rejects on network failure; 401, 422 and 500
 * arrive as a resolved promise. Without going through `request`, a `mutationFn`
 * treats "wrong password" as success and the hook `onError` is never called.
 */

import { createIsomorphicFn } from '@tanstack/react-start'

import { Env } from '#/env'
import { isRecord } from '#/lib/payload-guard'
import { isAnonymousScreenPath, signInSearch } from '#/lib/public-table-route'
import {
  WORKSPACE_COOKIE,
  WORKSPACE_HEADER,
  readWorkspaceCookie,
  readWorkspaceSlugFromCookies,
  writeWorkspaceCookie,
} from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'
import { getLocale } from '#/paraglide/runtime.js'
import type { ErrorEnvelope, Merge } from '@lowcodejs/shared'

import * as server from './http.server'

/**
 * The error body every API route returns: the `ErrorEnvelope` of the shared
 * contract (`shared/src/responses/envelope.ts`).
 */
export type HTTPErrorBody = Readonly<ErrorEnvelope>

/**
 * HTTP statuses the frontend tells apart. Not the whole backend list; it is
 * what changes UI behavior. The rest falls into the range (`>= 500`).
 */
export const HTTPStatus = {
  /** There was no response: DNS, CORS, backend down, aborted request. */
  NETWORK: 0,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
  GATEWAY_TIMEOUT: 504,
} as const

/**
 * The `code`s that change the screen **flow**, per the error responses of
 * `backend/openapi.json`. Not the whole list there: what only changes the
 * message needs no constant, because the message comes in `message`.
 *
 * Compare by `code` and never by message: the message is UI text and changes.
 */
export const HTTPErrorCode = {
  /**
   * Missing or expired session, coming from the guard
   * (`backend/app/middleware/authentication.middleware.ts`).
   * It is the only 401 that deserves a refresh: the sign-in `INVALID_CREDENTIALS`
   * is also 401, and renewing a token because of a wrong password would be an
   * extra request by mistake.
   */
  AUTHENTICATION_REQUIRED: 'AUTHENTICATION_REQUIRED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /**
   * The 401s the refresh route itself returns. They do not trigger renewal, and not
   * because of this list: they come from a call that already runs with
   * `skipRefresh`. They are here because the login screen tells them apart in the message.
   */
  INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  /** Refresh without cookie: the caller never had a session (anonymous visitor). */
  MISSING_REFRESH_TOKEN: 'MISSING_REFRESH_TOKEN',
  SESSION_REVOKED: 'SESSION_REVOKED',
  /**
   * 403 from the reduced-scope session (the password recovery one) on a route
   * that requires a full session. Proves the recovery session exists.
   */
  SESSION_SCOPE_FORBIDDEN: 'SESSION_SCOPE_FORBIDDEN',
  USER_INACTIVE: 'USER_INACTIVE',
  /** The 422 of the global handler and of row field validation. */
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  FORBIDDEN: 'FORBIDDEN',
  NOT_A_WORKSPACE_MEMBER: 'NOT_A_WORKSPACE_MEMBER',
  WORKSPACE_NOT_FOUND: 'WORKSPACE_NOT_FOUND',
  /** 404 from the route of a disabled extension: absence, not an error. */
  EXTENSION_NOT_ACTIVE: 'EXTENSION_NOT_ACTIVE',
  /** 403 from the Setup steps: bootstrap secret missing or wrong. */
  SETUP_SECRET_REQUIRED: 'SETUP_SECRET_REQUIRED',
  /** Local, does not come from the server: normalized network failure. */
  NETWORK_ERROR: 'NETWORK_ERROR',
  /** Local: error response without a valid JSON body (proxy, error HTML). */
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
  /** Local: the request deadline (`timeout`) expired before the response. */
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
  /** Local: the caller canceled (`signal`), e.g. the screen unmounted. */
  REQUEST_ABORTED: 'REQUEST_ABORTED',
  /** Local: success response whose body is not JSON (proxy HTML, maintenance page). */
  INVALID_RESPONSE_BODY: 'INVALID_RESPONSE_BODY',
} as const

/**
 * The `fetch` failure without a response, by cause. Everything became `NETWORK_ERROR`
 * ("não foi possível conectar"): an expired deadline on a long call and a screen
 * that unmounted midway looked like the server was down.
 */
const FETCH_FAILURE_BY_NAME: Readonly<
  Record<string, HTTPErrorBody | undefined>
> = {
  TimeoutError: {
    get message(): string {
      return m.kit_http_timeout()
    },
    status: HTTPStatus.NETWORK,
    code: HTTPErrorCode.REQUEST_TIMEOUT,
  },
  AbortError: {
    get message(): string {
      return m.kit_http_aborted()
    },
    status: HTTPStatus.NETWORK,
    code: HTTPErrorCode.REQUEST_ABORTED,
  },
}

/**
 * The body of an error response, read as `unknown`: only fields with the right
 * type pass. Proxy HTML or JSON of another shape becomes an empty body, and the
 * `HTTPError` falls back to defaults with the real status.
 */
function toErrorBody(value: unknown): Partial<HTTPErrorBody> {
  if (!isRecord(value)) return {}

  const body: {
    message?: string
    status?: number
    code?: string
    errors?: Record<string, string>
  } = {}
  if (typeof value.message === 'string') body.message = value.message
  if (typeof value.status === 'number') body.status = value.status
  if (typeof value.code === 'string') body.code = value.code
  body.errors = toFieldErrors(value.errors)
  return body
}

/** The 422 `errors`: only the `field -> message` text entries. */
function toFieldErrors(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined

  const errors: Record<string, string> = {}
  for (const [field, message] of Object.entries(value)) {
    if (typeof message === 'string') errors[field] = message
  }
  return errors
}

export class HTTPError extends Error {
  readonly status: number
  readonly code: string
  readonly errors?: Record<string, string>

  constructor(body: HTTPErrorBody) {
    super(body.message)
    this.name = 'HTTPError'
    this.status = body.status
    this.code = body.code
    this.errors = body.errors
  }

  /** Error attributable to payload fields: the 422 with `errors` filled in. */
  get isFieldError(): boolean {
    return Boolean(this.errors && Object.keys(this.errors).length > 0)
  }

  /** Server or network fault: 5xx and the synthetic status 0. */
  get isServerError(): boolean {
    return this.status >= 500 || this.status === HTTPStatus.NETWORK
  }

  /**
   * The API error inside what a `catch`, a query or a mutation caught, or
   * `null` when it was something else (a bug, an aborted upload). What was
   * thrown is `unknown`; this is the one place that asks whether it is ours
   * (`typescript.md` §2.1).
   */
  static from(error: unknown): HTTPError | null {
    if (error instanceof HTTPError) return error
    return null
  }

  /** Whether what was caught is an API error with `status`. */
  static hasStatus(error: unknown, status: number): boolean {
    return HTTPError.from(error)?.status === status
  }

  /** Whether what was caught is an API error with `code`. */
  static hasCode(error: unknown, code: string): boolean {
    return HTTPError.from(error)?.code === code
  }
}

/**
 * The message of what a `catch` caught: the `Error`'s, or `fallback` when what
 * was thrown is not one (a string, a value from a third-party callback).
 */
export function caughtMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message
  return fallback
}

/** What a `catch` caught as an `Error`: itself, or a new one with `fallback`. */
export function caughtError(error: unknown, fallback: string): Error {
  if (error instanceof Error) return error
  return new Error(fallback)
}

/** Whether what was caught is the abort of a `fetch`/upload (`AbortController`). */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/**
 * The API root, and it differs on each side.
 *
 * In the browser the public address applies. On SSR, the caller is Nitro, which
 * may reach the API through an internal Docker address; that is what
 * `SERVER_API_URL` covers, and why a single constant does not work here. The
 * public address is the build `VITE_API_URL` (see `env.ts`).
 *
 * Exported because not everything that points to the API goes through `request()`:
 * a download `href` and an image `src` are the browser fetching directly,
 * with no `fetch` in between.
 */
export const baseUrl = createIsomorphicFn()
  .client((): string => Env.API_URL)
  .server((): string => Env.SERVER_API_URL ?? Env.API_URL)

/**
 * In the browser there is nothing to do: `credentials: 'include'` already carries
 * the cookie both ways, and the spec forbids building the `Cookie` header by hand.
 * On the SSR server, the browser holds the cookie, one layer above, and
 * forwarding is mandatory. See `http.server.ts`.
 */
const inboundCookie = createIsomorphicFn()
  .client((): string | undefined => undefined)
  .server(server.inboundCookie)

const applySetCookie = createIsomorphicFn()
  .server(server.applySetCookie)
  .client((cookie: string | undefined) => cookie)

/**
 * The active workspace, which the API reads in the `X-Workspace` header to pick
 * the data plane. Without it the request runs on the **installation** plane, which
 * is not where domain data lives.
 *
 * Both sources are the same information over different channels: in the browser
 * the owner is the tab store; on SSR the store starts empty and the only channel
 * that crosses over is the cookie the store mirrors. See `lib/workspace-cookie.ts`.
 */
const activeWorkspace = createIsomorphicFn()
  .client(readWorkspaceCookie)
  .server((): string | null =>
    readWorkspaceSlugFromCookies(server.inboundCookie()),
  )

/**
 * Forgets the active workspace and says whether there was one. In the browser it
 * deletes the cookie; on SSR it deletes it through the response, and the caller
 * redirects so the next load already goes out without the stale `X-Workspace`.
 */
export const dropActiveWorkspace = createIsomorphicFn()
  .client((): boolean => {
    const had = Boolean(readWorkspaceCookie())
    writeWorkspaceCookie(null)
    return had
  })
  .server((): boolean => {
    const had = Boolean(readWorkspaceSlugFromCookies(server.inboundCookie()))
    if (had) server.expireResponseCookie(WORKSPACE_COOKIE)
    return had
  })

/**
 * The deadline of an API request, in milliseconds.
 *
 * There was no deadline at all: the only `signal` reaching `fetch` was TanStack
 * Query's, and it aborts when the component **unmounts**, not when time passes.
 * Without a cap, a server that accepts the connection and does not respond leaves
 * the promise hanging until the operating system limit, which in Node is in the
 * order of minutes.
 *
 * In the browser that is a frozen screen. On SSR it is worse: `beforeLoad` and
 * `loader` run inside Nitro's request cycle, so the whole HTML response is stuck
 * waiting, and the visitor gets a spinning tab with nothing.
 *
 * 15s is generous on purpose. This number does not exist to tighten the common
 * case, but for the pathology; the normal pace is set by the `retry` of
 * `query-context.ts`.
 */
const TIMEOUT = 15_000

/**
 * The deadline of operations that run **entirely inside the request**: importing
 * a table with records, cloning with data, creating a workspace from a template,
 * transcribing a document on an external API. None of them is "a server that does
 * not respond": it is real work, and with the common cap the client aborted at
 * 15s with "não foi possível conectar" while the server finished; the user saw an
 * error and the import was done.
 *
 * Whoever has this profile declares `timeout: LONG_TIMEOUT` on the call; the rest
 * stays on the short deadline.
 */
export const LONG_TIMEOUT = 5 * 60_000

/**
 * The `fetch` `init` plus the deadline, in milliseconds. Absent means `TIMEOUT`.
 */
export type SendInit = Merge<RequestInit, { timeout?: number }>

/**
 * The caller `signal` combined with the deadline. The first to abort wins.
 *
 * `AbortSignal.any` and not a hand-made `AbortController`: the two abort reasons
 * are independent (the component unmounted, or time ran out) and either one
 * must apply. Picking only one would lose the other.
 *
 * The `AbortSignal.timeout` timer does not keep the process alive and is collected
 * along with the signal, so there is nothing to clean up here.
 */
function deadline(
  signal: AbortSignal | null | undefined,
  ms: number = TIMEOUT,
): AbortSignal {
  const timeout = AbortSignal.timeout(ms)

  if (!signal) return timeout

  return AbortSignal.any([signal, timeout])
}

/** What `request` uses internally and no outside caller needs to pass. */
type RequestRetry = {
  /** Cookie to use instead of the incoming one: the result of a refresh on SSR. */
  readonly cookie?: string
  /** Refresh lock, so the refresh itself and the replay do not trigger another. */
  readonly skipRefresh?: boolean
  /** Receives the updated `Cookie` header when the response carries `Set-Cookie`. */
  readonly onSetCookie?: (cookie: string | undefined) => void
}

/**
 * One renewal at a time.
 *
 * The backend **rotates** the refresh: the presented token is spent and the new
 * pair carries another `jti`. That changed the weight of this dedupe: it stopped
 * being a network saving and now prevents five queries with a simultaneous 401
 * from presenting the same refresh five times.
 *
 * The dedupe is per tab, and the cookie is per origin: two tabs still present the
 * same token. That case is held up by the grace window of
 * `consumeRefreshToken`, on the server; here there is no way to coordinate tabs.
 *
 * On SSR the effect is different and serious: "at a time" needs an owner, and on
 * the server the owner is the **request**. A module variable would hand one
 * visitor's renewed cookie to another's render. It is the scope `runInRequestScope`
 * opens in `http.server.ts`, from the `src/start.ts` middleware.
 */
let clientRenewal: Promise<string | undefined> | null = null

const pendingRenewal = createIsomorphicFn()
  .client((): Promise<string | undefined> | null => clientRenewal)
  .server(() => server.requestScope()?.renewal ?? null)

const setPendingRenewal = createIsomorphicFn()
  .client((pending: Promise<string | undefined> | null) => {
    clientRenewal = pending
  })
  .server((pending: Promise<string | undefined> | null) => {
    const scope = server.requestScope()
    // Outside a request cycle (test, script) there is no open scope, and the
    // renewal simply is not shared. Deduplicating is an optimization, not a
    // correctness fix: each call still renews on its own.
    if (scope) scope.renewal = pending
  })

/**
 * Whether a 401 is worth a refresh. In the browser the refresh cookie is `HttpOnly` and
 * cannot be read, so it always tries. On SSR the header is in hand: without the refresh
 * pair the 401 goes straight to the route guard, instead of spending the per-address
 * quota of the refresh route that every visitor of this server shares (PERM-02).
 */
const canRenew = createIsomorphicFn()
  .server((cookie: string | undefined): boolean =>
    server.hasRefreshCookie(cookie),
  )
  .client((): boolean => true)

/** The login screen. Root route; see `routes/_authentication/_sign-in/`. */
const SIGN_IN_PATH = '/'

/**
 * The documents already sent to login. One `window` per document:
 * `location.assign` switches documents, and the next one starts outside of here.
 */
const redirectedToSignIn = new WeakSet<object>()

/**
 * Renews the session outside the cycle of an HTTP request.
 *
 * The `request` 401 renews by itself, but not everything that authenticates goes
 * through it: a Socket.IO handshake sends the access cookie as is, and the
 * server can only refuse it. Whoever gets that refusal calls this and reconnects.
 * It goes through the same queue as `renew`, so a query with 401 at the same instant
 * does not present the refresh twice.
 */
export async function renewSession(): Promise<void> {
  await renew(inboundCookie())
}

async function renew(cookie: string | undefined): Promise<string | undefined> {
  let pending = pendingRenewal()

  if (!pending) {
    pending = refresh(cookie)
    setPendingRenewal(pending)
  }

  try {
    return await pending
  } finally {
    if (pendingRenewal() === pending) setPendingRenewal(null)
  }
}

async function refresh(
  cookie: string | undefined,
): Promise<string | undefined> {
  let renewed: string | undefined

  await request<void>(
    '/authentication/refresh-token',
    { method: 'POST' },
    {
      cookie,
      skipRefresh: true,
      onSetCookie: (next) => {
        renewed = next
      },
    },
  )

  return renewed
}

/**
 * The request headers, with the caller's last: that is what lets it force the
 * installation plane with `X-Workspace: ''` without special handling.
 *
 * Everything goes through `Headers`, not object spread, for two reasons. The
 * caller `HeadersInit` may be a `Headers` instance or a list of pairs, and
 * spreading an instance copies nothing; the headers vanished silently. And header
 * names are case insensitive: in an object, `X-Workspace` and `x-workspace` would
 * be two keys, and `fetch` would join both values.
 */
function mergeHeaders(
  base: Readonly<Record<string, string>>,
  workspace: string | null | undefined,
  cookie: string | undefined,
  own: HeadersInit | undefined,
): Headers {
  const merged = new Headers(base)
  if (workspace) merged.set(WORKSPACE_HEADER, workspace)
  if (cookie) merged.set('cookie', cookie)

  for (const [name, value] of new Headers(own)) merged.set(name, value)

  return merged
}

/**
 * The session ended and refresh did not save it: in the browser, go to login. On
 * the server there is nothing to do here, the `HTTPError` bubbles up and the route
 * guard treats it as unauthenticated. The caller rethrows the error on both sides.
 *
 * Exported for the private layout (`routes/_private/-use-lost-session.ts`),
 * which sends through the same path the 401 that got past refresh and reached a
 * query or mutation.
 */
export const leaveLostSession = createIsomorphicFn()
  .client((error: unknown): void => {
    // Without a refresh cookie on the public table it is the anonymous visitor, whose
    // guard handles the 401 and moves on. Sending to login there kicked the visitor off
    // the page. Outside it, it is a session that ended (cookies deleted or expired)
    // and goes to login like any other; before, it bubbled up to the error
    // boundary as "Algo deu errado — Missing refresh token".
    if (
      error instanceof HTTPError &&
      error.code === HTTPErrorCode.MISSING_REFRESH_TOKEN &&
      isAnonymousScreenPath(window.location.pathname)
    ) {
      return
    }

    // Already being on login and failing again must not become a reload loop. And
    // one redirect per document: each query with 401 got here and
    // called `assign` again, restarting the login load (the GETs of
    // `/setup/status` and `/authentication/accounts` went out twice, AUTH-07a).
    if (
      window.location.pathname !== SIGN_IN_PATH &&
      !redirectedToSignIn.has(window)
    ) {
      redirectedToSignIn.add(window)
      const { redirect } = signInSearch(
        window.location.pathname + window.location.search,
      )
      let target = SIGN_IN_PATH
      if (redirect) target += `?redirect=${encodeURIComponent(redirect)}`
      window.location.assign(target)
    }
  })
  .server((): void => {})

/**
 * `fetch` with two extra guarantees: an error response becomes an exception, and an
 * expired session is renewed without the screen noticing. Every failure path (network,
 * unreadable body, API error) leaves here as an `HTTPError` with `status`
 * filled in, so the handler never needs `instanceof`.
 *
 * Returns the raw `Response`, which is what the CSV export consumes: it needs
 * the `Content-Disposition` and the body as a `Blob`, and still must not give up
 * the refresh on 401. Whoever only wants the JSON uses `request<T>()`.
 */
export async function send(
  path: string,
  init?: SendInit,
  retry?: RequestRetry,
): Promise<Response> {
  const cookie = retry?.cookie ?? inboundCookie()
  const workspace = activeWorkspace()

  /**
   * The header only exists when there is a body, and both halves of the condition
   * are defects we lived through.
   *
   * `FormData` builds its own `Content-Type`, with the `boundary` that separates the
   * parts. Declaring `application/json` over it would make the server look for the
   * boundary in a header that does not have it, and the upload would arrive as an empty body.
   *
   * And without a body the header cannot go either: Fastify only skips body parsing
   * when there is **no** `content-type`, so a bodyless `DELETE`/`PATCH`/`POST`
   * (the trash, the restore, the `refresh-token`) blew up with
   * `FST_ERR_CTP_EMPTY_JSON_BODY` and came back as a server error.
   *
   * Here, and not in each caller: a `Content-Type` forgotten in a future upload
   * would fail the same way.
   */
  // The API answers in the language of the screen, not the browser's:
  // `Accept-Language` is a CORS-safelisted header, so it adds no preflight,
  // and the caller can still override it (_standards/i18n.md §2).
  const headers: Record<string, string> = { 'Accept-Language': getLocale() }
  if (init?.body && !(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }

  let response: Response

  // `timeout` is ours, not `fetch`'s: it leaves the spread before getting there.
  const { timeout, ...fetchInit } = init ?? {}

  try {
    response = await fetch(baseUrl().concat(path), {
      ...fetchInit,
      // Sign-in responds 204 and returns the tokens in a cookie. Without
      // this the login "works" and does not authenticate.
      credentials: 'include',
      // After the `init` spread, otherwise the caller `signal` would overwrite
      // the deadline and the request would be uncapped again.
      signal: deadline(init?.signal, timeout),
      headers: mergeHeaders(headers, workspace, cookie, init?.headers),
    })
  } catch (error) {
    // `fetch` only rejects here: no response, so no real status.
    let name = ''
    if (error instanceof Error) name = error.name
    const known = FETCH_FAILURE_BY_NAME[name]
    if (known) throw new HTTPError(known)

    throw new HTTPError({
      message: m.kit_http_network_error(),
      status: HTTPStatus.NETWORK,
      code: HTTPErrorCode.NETWORK_ERROR,
    })
  }

  // Outside the callback `?.` on purpose: optional chaining does not evaluate the
  // argument when the callback does not exist, and forwarding `Set-Cookie` to the
  // browser applies to every response, not only the refresh one.
  const renewedCookie = applySetCookie(cookie, response)
  retry?.onSetCookie?.(renewedCookie)

  if (response.ok) return response

  // An unreadable body (proxy HTML, empty response) still becomes an HTTPError with
  // the real status; the UI never gets an error without `status`.
  let body: Partial<HTTPErrorBody> = {}

  try {
    const raw: unknown = await response.json()
    body = toErrorBody(raw)
  } catch {
    body = {}
  }

  if (
    response.status === HTTPStatus.UNAUTHORIZED &&
    body.code === HTTPErrorCode.AUTHENTICATION_REQUIRED &&
    !retry?.skipRefresh &&
    canRenew(cookie)
  ) {
    /*
      If the refresh also fails, the session ended; it is not a screen error.

      On the **server** the `HTTPError` bubbles up from here and the route guard treats
      it as unauthenticated, which is the right path there: the renderer can still
      redirect before sending HTML.

      In the **browser** there was no such owner. The query that got the 401 lives
      inside a component, so the error bubbled up to the error boundary and the user saw
      "Algo deu errado", even right after clicking sign out. Here the right
      response is to go to login, and through `location.assign` on purpose: the
      session died, and a router navigation would keep the in-memory state of a
      session that no longer exists.
    */
    let cookieRenewed: string | undefined

    try {
      cookieRenewed = await renew(cookie)
    } catch (error) {
      leaveLostSession(error)
      throw error
    }

    return await send(path, init, {
      cookie: cookieRenewed,
      skipRefresh: true,
    })
  }

  throw new HTTPError({
    message: body.message ?? m.kit_http_unexpected(),
    status: body.status ?? response.status,
    code: body.code ?? HTTPErrorCode.UNKNOWN_ERROR,
    errors: body.errors,
  })
}

/**
 * The API path with each interpolated value escaped:
 * apiPath`/tables/${slug}/rows/${rowId}`. It was
 * `'/tables/'.concat(encodeURIComponent(slug)).concat(...)` spelled out
 * in every factory and mutation; the literal stays literal, only the value is escaped.
 */
export function apiPath(
  strings: TemplateStringsArray,
  ...values: Array<string | number | boolean>
): string {
  let path = strings[0] ?? ''
  values.forEach((value, index) => {
    path += encodeURIComponent(value) + (strings[index + 1] ?? '')
  })
  return path
}

/**
 * The response JSON body.
 *
 * Every bodyless 2xx response is **204** (sign-in, refresh, deletions,
 * trash), and `JSON.parse('')` throws: `|| 'null'` covers that with no special
 * case per route and no type assertion. A 200 with HTML (proxy, maintenance page)
 * threw a raw `SyntaxError`, which is not `HTTPError` and escaped the whole
 * `onError` ladder.
 */
async function parseBody<T>(response: Response): Promise<T> {
  const text = await response.text()
  try {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- the one boundary where the API body takes the type its endpoint declares
    return JSON.parse(text || 'null')
  } catch {
    throw invalidBody(response)
  }
}

function invalidBody(response: Response): HTTPError {
  return new HTTPError({
    message: m.kit_http_invalid_body(),
    status: response.status,
    code: HTTPErrorCode.INVALID_RESPONSE_BODY,
  })
}

/**
 * `send()` plus reading the body as JSON. It is what 99% of the calls use.
 *
 * **The contract boundary.** `T` is not checked at runtime: it is the type the
 * factory declares for the response, and it holds because the server responds with
 * the same contract: the response schemas of `@lowcodejs/shared`
 * (`shared/src/responses/`, `architecture.md` §10), the one place the types live.
 * This is the only point where the body becomes that type; no caller asserts it.
 * A response read field by field with a type written in the call itself, with no
 * counterpart in the contract (the `{ data }` envelope, a `{ message }`), uses
 * `requestChecked`, which checks the shape before returning.
 */
export async function request<T>(
  path: string,
  init?: SendInit,
  retry?: RequestRetry,
): Promise<T> {
  return parseBody<T>(await send(path, init, retry))
}

/**
 * `request()` with the body shape checked by the guard (`shapeGuard` from
 * `lib/payload-guard`). A body out of shape becomes the same unreadable-body
 * `HTTPError`, instead of an `undefined` read three screens later.
 */
export async function requestChecked<T>(
  path: string,
  isValid: (body: unknown) => body is T,
  init?: SendInit,
  retry?: RequestRetry,
): Promise<T> {
  const response = await send(path, init, retry)
  const body = await parseBody<unknown>(response)
  if (isValid(body)) return body
  throw invalidBody(response)
}
