/**
 * The Start configuration that applies to the whole server.
 *
 * The file is detected by name, with no registration anywhere, and exists for a
 * single reason: opening a per-request scope before anything runs inside
 * it. Request middleware runs before every request, including server
 * routes, SSR and server functions, which is exactly the boundary the scope
 * must cover, because a route `beforeLoad` is SSR and goes through no server
 * function at all.
 *
 * Without it, the token renewal promise becomes a module variable on the server,
 * shared by every visitor the same Nitro process serves at the same
 * time, and one visitor's renewed cookie enters another's render.
 */

import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from '@tanstack/react-start'

import { Env } from '#/env'
import { runInRequestScope } from '#/integrations/tanstack-query/http.server'
import { withPrivateCacheControl } from '#/lib/cache-control'
import {
  createCspNonce,
  withContentSecurityHeaders,
} from '#/lib/content-security-policy'

/**
 * `http.server.ts` is server-only by its suffix, and the `node:async_hooks` it
 * imports never enters the browser bundle. The static import here is safe
 * even with this file entering both environments: the only use is the
 * middleware `.server()`, which the Start compiler removes in the client
 * build, and the import left unused goes along (guide/import-protection: the
 * compiler prunes the imports the rewrite leaves unused, and in the build the
 * violation check runs after tree-shaking). Checked by running the
 * `StartCompiler` in the `client` environment over this file and over `http.ts`:
 * neither comes out with the `http.server` import.
 */
const requestScope = createMiddleware({ type: 'request' }).server(({ next }) =>
  runInRequestScope(next),
)

/**
 * A server function is a same-origin RPC endpoint, and without this any page of
 * another site could call it with the visitor's session cookie along, which
 * is exactly what CSRF is. Start itself warns at boot while the
 * middleware is not registered.
 *
 * The `filter` limits the check to what needs it: the server routes
 * (`/robots.txt`, `/sitemap.xml`) are public GETs without side effects, and
 * SSR is not a request a browser from another origin can forge with
 * credentials.
 *
 * The middleware default is already the right one here: `Sec-Fetch-Site: same-origin`,
 * `Origin` checked against the trusted origin, `Referer` as fallback, and a
 * request with none of the three **refused**, which is the opposite of the backend
 * CORS branch, and is right in both: there a caller without `Origin` is not a
 * browser and has no restriction to bypass; here the call is born from a page.
 */
const csrf = createCsrfMiddleware({
  filter: ({ handlerType }) => handlerType === 'serverFn',
})

/**
 * Who can frame the page and the content policy, per request
 * (`lib/content-security-policy.ts`, `lib/frame-policy.ts`, TASKS 1.29 and
 * 2.21). The nonce is born here and travels in the context (`next({ context })`,
 * _doc-lib/tanstack-start.md#guide/middleware) to `getRouter`, which puts it
 * in `ssr.nonce` for the SSR inline scripts. It stays here, and not in Nitro's
 * `routeRules`, because the header changes per path and per
 * request, and the Nitro rule is static. First in the list: it wraps the
 * others, including the CSRF refusal.
 */
const securityPolicy = createMiddleware({ type: 'request' }).server(
  async ({ next, pathname }) => {
    const cspNonce = createCspNonce()
    const result = await next({ context: { cspNonce } })
    return {
      ...result,
      response: withContentSecurityHeaders(
        withPrivateCacheControl(result.response),
        {
          pathname,
          nonce: cspNonce,
          // Enforced in production (TASKS 1.29); CSP_ENFORCE=false is the off
          // switch until the final test round. The report header always goes out.
          enforce: import.meta.env.PROD && Env.CSP_ENFORCE,
          apiBaseUrl: Env.API_URL,
          storageOrigins: Env.CSP_STORAGE_ORIGINS,
          googleDrive: Env.CSP_GOOGLE_DRIVE,
        },
      ),
    }
  },
)

export const startInstance = createStart(() => ({
  requestMiddleware: [securityPolicy, requestScope, csrf],
}))
