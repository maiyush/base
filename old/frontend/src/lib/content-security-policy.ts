import { framingHeadersFor } from '#/lib/frame-policy'

/**
 * The content security policy of every page (TASKS 1.29), built per request
 * because the inline scripts of the SSR carry a nonce that changes on each one.
 *
 * Two headers, on purpose:
 *
 * - `Content-Security-Policy` (enforced, production only) carries what was
 *   checked against the code: `frame-ancestors` (`lib/frame-policy.ts`),
 *   `object-src 'none'`, `base-uri 'self'`, `img-src` and `connect-src` on the
 *   app, the API and the storage origins (régua #235: the browser PUTs the
 *   presigned parts and loads images straight from the bucket, whose origin
 *   comes from `CSP_STORAGE_ORIGINS`), and `script-src` with the nonce. The
 *   `<Scripts/>` of TanStack Start, the dehydrated router state, the streaming
 *   SSR of React and `<HeadContent/>` read the nonce from the router
 *   (`router.options.ssr.nonce`, set in `src/router.tsx`), and the client reads
 *   it back from `<meta property="csp-nonce">`. The official TanStack pages do
 *   not document per-request nonce generation in Start (página oficial não
 *   conferida): this follows the installed code, `router-core` 1.171
 *   (`ssr/hydrationScripts.js`, `load-client.js`) and `react-router` 1.170
 *   (`Scripts.js`, `headContentUtils.js`, `ssr/renderRouterToStream.js`).
 *   `'unsafe-eval'` was added because Zod, the old form validator, compiled
 *   each schema with `new AsyncFunction`. Zod, the validator now, falls back to
 *   interpretation when `eval` is blocked, so it no longer needs it; it stays
 *   until the final test round proves Monaco, bpmn-js and form-js without it.
 *   It does not reopen the vector that matters, an injected `<script>` or inline
 *   handler, which the nonce blocks.
 * - `Content-Security-Policy-Report-Only` keeps the rest in report mode, with
 *   the nonce: `default-src`, `font-src`, `style-src` and `form-action`.
 *   `style-src` and `font-src` carry the API origin too: the `theme.css` of the
 *   active template and its fonts are served by the API (`/templates/:id/...`).
 * - `CSP_GOOGLE_DRIVE=true` adds the Google hosts the Drive integration loads
 *   (`GOOGLE_DRIVE_*_HOSTS`) to `script-src`, `connect-src` and, in report mode,
 *   `frame-src`. Off by default: the allowlist stays narrow for whoever does not
 *   use it (`docs/DECISIONS.md` #72).
 *
 * In development nothing is enforced besides `frame-ancestors`: the Vite dev
 * server injects its own scripts, which carry no nonce.
 */

/** The API origins, for `img-src` and `connect-src` (http and its websocket). */
export function apiOriginsOf(apiBaseUrl: string): Array<string> {
  try {
    const { origin } = new URL(apiBaseUrl)
    return [origin, origin.replace(/^http/, 'ws')]
  } catch {
    // A malformed URL cannot take the page down: the report shows what is missing.
    return []
  }
}

/** A fresh nonce: 128 random bits in base64, as CSP Level 3 asks. */
export function createCspNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
}

/**
 * The nonce the request middleware put in the Start context. Read as
 * `unknown` and narrowed here: the typed context of `getGlobalStartContext`
 * depends on the router type, and `getRouter`, which asks for it, defines that
 * type, so TypeScript resolves the cycle to `never`.
 */
export function cspNonceOf(context: unknown): string | undefined {
  if (typeof context !== 'object' || context === null) return undefined
  if (!('cspNonce' in context) || typeof context.cspNonce !== 'string')
    return undefined
  return context.cspNonce
}

/**
 * What the Google Drive integration needs, added only with `CSP_GOOGLE_DRIVE=true`:
 * the Identity Services and Picker scripts, the sign-in call and the Picker frame.
 * The list comes from what the two libraries load (página oficial não conferida:
 * `developers.google.com` was outside the session network); confirm it against the
 * CSP violations in the browser console of the first instance that turns it on.
 */
export const GOOGLE_DRIVE_SCRIPT_HOSTS: ReadonlyArray<string> = [
  'https://accounts.google.com',
  'https://apis.google.com',
  'https://www.gstatic.com',
]
export const GOOGLE_DRIVE_CONNECT_HOSTS: ReadonlyArray<string> = [
  'https://accounts.google.com',
]
export const GOOGLE_DRIVE_FRAME_HOSTS: ReadonlyArray<string> = [
  'https://accounts.google.com',
  'https://docs.google.com',
  'https://content.googleapis.com',
]

/** The rest of the policy, in report mode, with the nonce. */
export function reportOnlyPolicy(
  nonce: string,
  apiBaseUrl: string,
  googleDrive = false,
): string {
  const [api = ''] = apiOriginsOf(apiBaseUrl)
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    [
      "script-src 'self'",
      `'nonce-${nonce}'`,
      ...scriptHostsOf(googleDrive),
    ].join(' '),
    ...frameDirectiveOf(googleDrive),
    `style-src 'self' 'unsafe-inline' ${api}`.trim(),
    `font-src 'self' data: ${api}`.trim(),
  ].join('; ')
}

function scriptHostsOf(googleDrive: boolean): ReadonlyArray<string> {
  if (!googleDrive) return []
  return GOOGLE_DRIVE_SCRIPT_HOSTS
}

function connectHostsOf(googleDrive: boolean): ReadonlyArray<string> {
  if (!googleDrive) return []
  return GOOGLE_DRIVE_CONNECT_HOSTS
}

function frameDirectiveOf(googleDrive: boolean): Array<string> {
  if (!googleDrive) return []
  return [["frame-src 'self'", ...GOOGLE_DRIVE_FRAME_HOSTS].join(' ')]
}

/**
 * The enforced directives, after the `frame-ancestors` of the page. Network
 * hosts in `img-src` and `connect-src`: the app itself, the API and the
 * storage origins, nothing else (régua #235). `data:` and `blob:` are not
 * hosts: the upload preview is a `blob:` URL and an image source may be
 * `data:image/…`.
 */
export function enforcedDirectives(input: ContentSecurityInput): Array<string> {
  const [api = '', socket = ''] = apiOriginsOf(input.apiBaseUrl)
  const storage = input.storageOrigins
  return [
    "object-src 'none'",
    "base-uri 'self'",
    [
      `script-src 'self' 'nonce-${input.nonce}' 'unsafe-eval'`,
      ...scriptHostsOf(input.googleDrive),
    ].join(' '),
    ["img-src 'self' data: blob:", api, ...storage].filter(Boolean).join(' '),
    [
      "connect-src 'self'",
      api,
      socket,
      ...storage,
      ...connectHostsOf(input.googleDrive),
    ]
      .filter(Boolean)
      .join(' '),
  ]
}

export type ContentSecurityInput = {
  readonly pathname: string
  readonly nonce: string
  readonly enforce: boolean
  readonly apiBaseUrl: string
  /** Public origins of the S3/R2 buckets (`Env.CSP_STORAGE_ORIGINS`). */
  readonly storageOrigins: ReadonlyArray<string>
  /** `Env.CSP_GOOGLE_DRIVE`: lets the Drive integration's Google hosts in. */
  readonly googleDrive: boolean
}

/** The security headers of the page at `pathname`, framing included. */
export function contentSecurityHeadersFor(
  input: ContentSecurityInput,
): Readonly<Record<string, string>> {
  const framing = framingHeadersFor(input.pathname)
  const directives = [framing['Content-Security-Policy']]
  if (input.enforce) directives.push(...enforcedDirectives(input))

  return {
    ...framing,
    'Content-Security-Policy': directives.join('; '),
    'Content-Security-Policy-Report-Only': reportOnlyPolicy(
      input.nonce,
      input.apiBaseUrl,
      input.googleDrive,
    ),
  }
}

/**
 * The response with the security headers of its page. A new `Response` over
 * the same body: the one the handler returned may have immutable headers (a
 * redirect), and streaming SSR keeps streaming.
 */
export function withContentSecurityHeaders(
  response: Response,
  input: ContentSecurityInput,
): Response {
  const secured = new Response(response.body, response)
  for (const [name, value] of Object.entries(contentSecurityHeadersFor(input)))
    secured.headers.set(name, value)
  return secured
}
