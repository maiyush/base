import { createIsomorphicFn } from '@tanstack/react-start'

/**
 * Browser preference cookie (active workspace, theme): read on both
 * sides, written only by the browser.
 *
 * It is not httpOnly on purpose: the page JavaScript writes it. One year,
 * because it is a preference and not a session.
 */
const PREFERENCE_MAX_AGE = 60 * 60 * 24 * 365

/**
 * The value of `name` in a raw `Cookie` header, or `null`.
 *
 * Serves both sides: `document.cookie` in the browser and the request header on the
 * server have the same format.
 */
export function readCookie(
  cookies: string | null | undefined,
  name: string,
): string | null {
  if (!cookies) return null

  for (const part of cookies.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=')
    if (rawKey !== name) continue

    const value = rest.join('=').trim()
    if (value) return decodeCookieValue(value)
  }

  return null
}

/**
 * `decodeURIComponent` throws `URIError` on a loose `%` (`%E0`, `%`). The cookie is
 * read on every request, on both sides: a malformed value (written by
 * another application on the same domain, or edited by hand) brought down every
 * `request()` and the whole SSR. Malformed counts as missing.
 */
function decodeCookieValue(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

/** Writes the preference in the browser; `null` deletes it. On the server it does nothing. */
export const writePreferenceCookie = createIsomorphicFn()
  .client((name: string, value: string | null): void => {
    let flags = 'path=/; SameSite=Lax'
    if (window.location.protocol === 'https:') flags += '; Secure'

    if (!value) {
      document.cookie = `${name}=; ${flags}; max-age=0`
      return
    }
    document.cookie = `${name}=${encodeURIComponent(value)}; ${flags}; max-age=${PREFERENCE_MAX_AGE}`
  })
  .server((): void => {})
