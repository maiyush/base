/**
 * The parts of `request` that only exist on the SSR server.
 *
 * With SSR, the first navigation is rendered by Nitro, and it is Nitro, not the
 * browser, that talks to the API. The `fetch` `credentials: 'include'` does not
 * help there: the browser holds the cookie, and it is one layer above. Without
 * the forwarding here, every server-rendered `beforeLoad` would see 401.
 *
 * This module imports `@tanstack/react-start/server` and so can never enter
 * the browser bundle. Its consumer is the `.server()` of a
 * `createIsomorphicFn` in `http.ts`, and the Start plugin removes both the call
 * and this import from the client build.
 */

import { AsyncLocalStorage } from 'node:async_hooks'

import {
  appendResponseHeader,
  getRequestHeader,
} from '@tanstack/react-start/server'

/**
 * What must hold per request, not per process.
 *
 * Today only token renewal lives here. A renewal promise stored in a module
 * variable would be shared by every visitor the SSR server handles at the same
 * time, and the second to reuse it would get the first one's renewed cookie:
 * one visitor's session inside another's render.
 *
 * It is the same rule that makes the `QueryClient` be born per request: on the
 * server, module scope is everybody's scope.
 */
export type RequestScope = {
  renewal: Promise<string | undefined> | null
}

const storage = new AsyncLocalStorage<RequestScope>()

/**
 * Opens a scope and runs `fn` inside it. The caller is the request middleware
 * registered in `src/start.ts`, which Start runs before every request: SSR,
 * server route and server function.
 */
export function runInRequestScope<T>(fn: () => T): T {
  return storage.run({ renewal: null }, fn)
}

/**
 * The scope of the current request, or `undefined` outside one: test, script,
 * any code that runs without the middleware having opened the scope.
 */
export function requestScope(): RequestScope | undefined {
  return storage.getStore()
}

/**
 * The `Cookie` header the browser sent to Nitro, to be forwarded verbatim to
 * the API.
 *
 * Verbatim is a requirement, not a preference: the value is not reinterpreted at
 * any point of the path, and rebuilding it would only open room for an encoding
 * difference between what the browser sent and what the API receives.
 */
export function inboundCookie(): string | undefined {
  try {
    return getRequestHeader('cookie')
  } catch {
    // Outside a request cycle (test, script) there is no cookie to forward.
    return undefined
  }
}

/**
 * Copies the `Set-Cookie`s the API returned into the response Nitro will send
 * to the browser, and returns the already updated `Cookie` header.
 *
 * The return value is what makes the replay after a refresh use the new cookie
 * instead of the one that was just replaced.
 */
export function applySetCookie(
  cookie: string | undefined,
  response: Response,
): string | undefined {
  const values = response.headers.getSetCookie()

  if (!values.length) return cookie

  try {
    appendResponseHeader('set-cookie', values)
  } catch {
    // Same as `inboundCookie`: without a request in progress, there is nowhere to write.
  }

  return mergeCookieHeader(cookie, values)
}

/**
 * Whether the `Cookie` header carries a refresh token, under its plain name or the
 * `__Host-` one the API uses in production.
 *
 * Without it there is nothing to renew, and on SSR trying anyway is not harmless: every
 * visitor reaches the API from this server's address, and the refresh route is rate
 * limited per address. Anonymous renders spent the quota of everyone and, once it ran
 * out, the 429 of the refresh reached the route guard as a screen error.
 */
export function hasRefreshCookie(cookie: string | undefined): boolean {
  if (!cookie) return false
  return cookie.split(';').some((pair) => {
    const eq = pair.indexOf('=')
    if (eq === -1) return false
    const name = pair.slice(0, eq).trim()
    const value = pair.slice(eq + 1).trim()
    return (
      (name === 'refreshToken' || name === '__Host-refreshToken') &&
      value !== ''
    )
  })
}

/** Deletes a browser cookie through the response Nitro will send. */
export function expireResponseCookie(name: string): void {
  try {
    appendResponseHeader(
      'set-cookie',
      `${name}=; Path=/; Max-Age=0; SameSite=Lax`,
    )
  } catch {
    // Same as `inboundCookie`: without a request in progress, there is nowhere to write.
  }
}

/**
 * Applies the `name=value` pairs of a `Set-Cookie` list over a `Cookie` header:
 * replaces what exists, appends what does not.
 *
 * Exported for testing; it is the only logic in this file that is not a direct
 * call to Start.
 */
export function mergeCookieHeader(
  cookie: string | undefined,
  setCookies: ReadonlyArray<string>,
): string {
  const pairs = new Map<string, string>()

  for (const entry of cookie?.split(';') ?? []) {
    const separator = entry.indexOf('=')
    if (separator < 0) continue
    pairs.set(entry.slice(0, separator).trim(), entry.slice(separator + 1))
  }

  for (const value of setCookies) {
    // The pair comes before the first `;`. The rest are attributes (`Path`,
    // `HttpOnly`, `Max-Age`) that do not exist in the `Cookie` header.
    // `split` always returns at least one piece; the check only makes it
    // explicit.
    const [pair, ...attributes] = value.split(';')
    if (pair === undefined) continue
    const separator = pair.indexOf('=')
    if (separator < 0) continue
    const name = pair.slice(0, separator).trim()

    // An expired Set-Cookie is the API deleting the cookie (logout, refused
    // refresh). The browser removes it; merging it as `name=` made the replay
    // still send it, empty.
    if (isExpiredSetCookie(attributes)) {
      pairs.delete(name)
      continue
    }

    pairs.set(name, pair.slice(separator + 1))
  }

  return Array.from(pairs, ([name, value]) => `${name}=${value}`).join('; ')
}

/**
 * Zero or negative `Max-Age`, or `Expires` in the past: the cookie was deleted
 * (RFC 6265, sections 5.2.2 and 5.2.1). `Max-Age` wins over `Expires` when both
 * come together.
 */
function isExpiredSetCookie(attributes: ReadonlyArray<string>): boolean {
  let expires: string | null = null

  for (const attribute of attributes) {
    const separator = attribute.indexOf('=')
    if (separator < 0) continue
    const key = attribute.slice(0, separator).trim().toLowerCase()
    const value = attribute.slice(separator + 1).trim()
    if (key === 'max-age') return Number(value) <= 0
    if (key === 'expires') expires = value
  }

  if (expires === null) return false
  const time = Date.parse(expires)
  return !Number.isNaN(time) && time <= Date.now()
}
