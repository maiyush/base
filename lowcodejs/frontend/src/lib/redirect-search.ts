/** The search of the login screens: where to go back after signing in. */
export type RedirectSearch = {
  /** Where to go back after login (link opened without a session). */
  redirect?: string
}

/**
 * The login `?redirect=`, accepted only if it is a path of this origin
 * (`_standards/frontend.md` §3). Anything else (`//host`, `/\host`,
 * `https://...`, `javascript:`) vanishes from the search and the login falls back to home: the
 * parameter comes from the URL, and following an external target after login would be
 * an open redirect.
 */
export function validateRedirectSearch(
  search: Record<string, unknown>,
): RedirectSearch {
  const value = search.redirect
  if (typeof value !== 'string') return {}
  if (!/^\/(?![/\\])/.test(value)) return {}
  // Controls the browser discards when resolving (`/\t/host`), and the
  // backslash, which it reads as a slash.
  const unsafe = Array.from(value).some(
    (char) => char.charCodeAt(0) < 0x20 || char === '\\',
  )
  if (unsafe) return {}
  return { redirect: value }
}
