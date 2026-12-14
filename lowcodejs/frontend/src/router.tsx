import type { QueryClient } from '@tanstack/react-query'
import {
  createRouter,
  parseSearchWith,
  stringifySearchWith,
} from '@tanstack/react-router'
import type { Router } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { getGlobalStartContext } from '@tanstack/react-start'

import { NotFoundPage } from '#/components/common/not-found-page'
import { RouteError, RoutePending } from '#/components/common/route-status'
import { cspNonceOf } from '#/lib/content-security-policy'

import { getContext } from './integrations/tanstack-query/query-context'
import { deLocalizeUrl, localizeUrl } from './paraglide/runtime.js'
import { routeTree } from './routeTree.gen'

export type RouterContext = {
  readonly queryClient: QueryClient
}

/**
 * The search value that is really JSON: object, list or quoted text.
 * The rest (`404`, `true`, `asc`) throws and stays as text. Throwing is the contract
 * of `parseSearchWith`/`stringifySearchWith`: that is how they know the
 * value is not JSON.
 */
export function parseJsonSearchValue(value: string): unknown {
  const first = value.charAt(0)
  if (first !== '{' && first !== '[' && first !== '"') {
    throw new Error('valor de search sem forma de JSON')
  }
  return JSON.parse(value)
}

/**
 * This application's router: the generated tree, without a trailing slash and with
 * `structuralSharing` on by default. It is the type the `Register`
 * (`integrations/tanstack-router.d.ts`) publishes for every route.
 */
export type AppRouter = Router<typeof routeTree, 'never', true>

export const getRouter = (): AppRouter => {
  const context = getContext()
  const startContext: unknown = getGlobalStartContext()

  const router = createRouter({
    routeTree,
    context,
    /**
     * The nonce of this request (`src/start.ts`) on every inline script of
     * the SSR; the client reads it back from `<meta property="csp-nonce">`.
     * `getGlobalStartContext` is `undefined` in the browser. Official page
     * on per-request nonce in Start: página oficial não conferida (installed
     * code, `lib/content-security-policy.ts`).
     */
    ssr: { nonce: cspNonceOf(startContext) },
    /**
     * The locale lives in the URL (`/es/...`, `/en/...`; pt-BR without
     * prefix) and never in the route tree: the router matches the address
     * without the prefix and writes it back on every link it builds. For
     * pt-BR both functions return the URL untouched, so every existing
     * address keeps working (_doc-lib/tanstack-router.md#guide/url-rewrites,
     * https://tanstack.com/router/latest/docs/guide/url-rewrites;
     * _doc-lib/paraglide.md#/tanstack-start,
     * https://paraglidejs.com/tanstack-start).
     */
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url),
      output: ({ url }) => localizeUrl(url),
    },
    defaultPreload: 'intent',
    // 0 = delegates staleness to React Query (the queries' staleTime). The
    // recommended default when using the TanStack Query integration
    // (_doc-lib/tanstack-router.md#guide/preloading).
    defaultPreloadStaleTime: 0,
    // Kept on purpose: the default (1000 ms) would hold the previous page on
    // screen for up to a second before the route skeleton shows, and every
    // list and detail route has a `pendingComponent` (plus
    // `defaultPendingComponent` below) that the user sees on navigation.
    defaultPendingMs: 0,
    scrollRestoration: true,
    defaultStructuralSharing: true,
    // A URL value is text. The TanStack default does `JSON.parse` on every
    // value: `?statuses=404` arrived as a number and `?inteiro=6` vanished from the filter
    // (the `lib/list-search.ts` checkers want strings), and to
    // keep the type on the way back it wrote `statuses=%22404%22` and
    // `trashed=%22true%22`. Only objects, lists and quoted text go through
    // JSON.
    parseSearch: parseSearchWith(parseJsonSearchValue),
    stringifySearch: stringifySearchWith(JSON.stringify, parseJsonSearchValue),
    /**
     * `notFound()` thrown in a child route lands here, not only in `__root`: without
     * this the child without its own `notFoundComponent` showed TanStack's built-in
     * screen.
     */
    defaultNotFoundComponent: () => <NotFoundPage />,
    /**
     * A child route without its own `pendingComponent` (e.g. `/tables/:slug/methods`)
     * stayed frozen, with no loading sign, while the loader ran.
     */
    defaultPendingComponent: RoutePending,
    /**
     * The exit for everything that fails and was not handled.
     *
     * Before, only `__root` had an `errorComponent`, so the error of a child route
     * `loader` fell on TanStack's built-in screen: an unstyled block of text
     * in production. Here it applies to every route, and the distinction between 4xx and
     * 5xx lives inside `RouteError`.
     */
    defaultErrorComponent: ({ error, reset }) => (
      <RouteError
        error={error}
        resetErrorBoundary={reset}
      />
    ),
  })

  /**
   * This integration is what mounts `QueryClientProvider`, wrapping the router's own
   * `Wrap`. The hand-written provider that existed here was a second
   * provider nested over the same client: redundant, and an invitation for someone to
   * pass another client to it and end up with two caches.
   */
  setupRouterSsrQueryIntegration({
    router,
    queryClient: context.queryClient,
  })

  return router
}
