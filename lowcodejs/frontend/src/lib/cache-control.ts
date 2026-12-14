/**
 * What every response of the app handler (SSR HTML, server functions, server
 * routes) says to caches when the handler did not say anything itself.
 *
 * The HTML depends on the session cookie (the private area, the workspace
 * plane in the root loader, the public table that shows more to whoever is
 * signed in), so no shared cache may keep it and no browser may store it for
 * the next person on the machine. A server route that is the same for every
 * visitor (`robots.txt`, the sitemap) sets its own header and keeps it.
 *
 * The hashed `/assets/**` never reach this handler: Nitro serves them as
 * static files with the `immutable` rule of `vite.config.ts`.
 */
export const PRIVATE_CACHE_CONTROL = 'private, no-store'

/**
 * The response with `Cache-Control: private, no-store` unless it already has
 * one. A new `Response` over the same body: the one the handler returned may
 * have immutable headers (a redirect), and streaming SSR keeps streaming.
 */
export function withPrivateCacheControl(response: Response): Response {
  if (response.headers.has('Cache-Control')) return response
  const uncached = new Response(response.body, response)
  uncached.headers.set('Cache-Control', PRIVATE_CACHE_CONTROL)
  return uncached
}
