/**
 * Paths the anonymous visitor can open without going to login: a table's list and
 * record, which the backend allows or denies through the bindings. The optional
 * `/w/<workspace>` prefix is the shared link (`w/$workspace/$.tsx`).
 *
 * `new`, `create`, `clone`, `import-file` and `schema-import` are create
 * screens, not slugs: without the exclusion the regex treated them as a public table, and
 * the anonymous visitor saw "Acesso negado" instead of the login.
 */
const RESERVED_TABLE_SEGMENT =
  '(?!(?:new|create|clone|import-file|schema-import)(?:\\/|$))'

const TABLE_VIEW = new RegExp(
  `^(?:\\/w\\/[^/]+)?\\/tables\\/${RESERVED_TABLE_SEGMENT}[^/]+(?:\\/?|\\/row\\/?.*)$`,
)

// Friendly record URL: /tables/:slug/:rowSlug, same public treatment
// as /tables/:slug/row (excludes reserved sub-routes).
const ROW_FRIENDLY_URL = new RegExp(
  `^(?:\\/w\\/[^/]+)?\\/tables\\/${RESERVED_TABLE_SEGMENT}[^/]+\\/(?!(?:row|detail|edit|field|methods|group)(?:\\/|$))[^/]+\\/?$`,
)

export function isPublicTableViewPath(pathname: string): boolean {
  return TABLE_VIEW.test(pathname) || ROW_FRIENDLY_URL.test(pathname)
}

/**
 * Screens for those without a session: login, sign-up, password recovery and
 * Setup. A 401 there is the normal state, not a lost session, and sending to login
 * with `?redirect=` took the visitor off the screen they opened.
 */
const ANONYMOUS_SCREEN =
  /^\/(?:$|sign-up(?:\/|$)|forgot-password(?:\/|$)|setup(?:\/|$))/

export function isAnonymousScreenPath(pathname: string): boolean {
  return ANONYMOUS_SCREEN.test(pathname) || isPublicTableViewPath(pathname)
}

const SIGNED_OUT_KEY = 'lowcodejs:signed-out'

/** The sign-out was the user's: the next login does not go back to the previous screen. */
export function markSignedOut(): void {
  try {
    sessionStorage.setItem(SIGNED_OUT_KEY, '1')
  } catch {
    // Without storage (private tab): it only loses the hint, the login opens the same.
  }
}

/**
 * The login target when the session ends: the current path comes along
 * (shared link, FE-032), except right after signing out on purpose.
 */
export function signInSearch(back: string): { redirect?: string } {
  // Read without deleting: guard and transport both ask on the same exit.
  // The next sign-in deletes it (`clearSignedOut`).
  let signedOut = false
  try {
    signedOut = sessionStorage.getItem(SIGNED_OUT_KEY) === '1'
  } catch {
    signedOut = false
  }
  if (signedOut || back === '/' || back === '') return {}
  return { redirect: back }
}

export function clearSignedOut(): void {
  try {
    sessionStorage.removeItem(SIGNED_OUT_KEY)
  } catch {
    // Without storage: nothing to delete.
  }
}
