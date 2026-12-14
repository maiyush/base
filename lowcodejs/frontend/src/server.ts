import handler from '@tanstack/react-start/server-entry'

import { paraglideMiddleware } from './paraglide/server.js'

/**
 * The server entry: every request runs inside Paraglide's per-request locale
 * context, so `getLocale()` during SSR answers for this request and never for
 * a concurrent one (AsyncLocalStorage).
 *
 * The ORIGINAL `req` goes to the handler, not the delocalized one the callback
 * receives: the router strips the locale prefix itself (`rewrite` in
 * `router.tsx`), and handing it an already stripped URL is the redirect loop
 * the official page warns about (_doc-lib/paraglide.md#/middleware,
 * https://paraglidejs.com/middleware; _doc-lib/paraglide.md#/tanstack-start,
 * https://paraglidejs.com/tanstack-start).
 *
 * With the `['url', 'baseLocale']` strategy the URL always decides the locale,
 * so the middleware never redirects: an address without prefix is pt-BR, as
 * every address was before the other languages existed.
 */
export default {
  fetch(req: Request): Promise<Response> {
    return paraglideMiddleware(req, () => handler.fetch(req))
  },
}
