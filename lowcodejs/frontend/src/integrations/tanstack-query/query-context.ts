/**
 * The `QueryClient` that goes into the router context.
 *
 * It stays in this file, and not next to the `queries/` factories, to match
 * `adacaibs` and `simple-hub`: the three projects share this layer, and a
 * file that changes place between them is friction every time a fix
 * needs to be carried to all three.
 *
 * The content is the same as before: same defaults, same browser singleton.
 */

import { QueryClient } from '@tanstack/react-query'
import { createIsomorphicFn } from '@tanstack/react-start'

import type { RouterContext } from '#/router'

import { HTTPError } from './http'

/** The current render is the SSR server's. */
const isServerRender = createIsomorphicFn()
  .client((): boolean => false)
  .server((): boolean => true)

/**
 * On the server there is no second attempt: it is TanStack Query's own default
 * ("On the server, retries default to 0 to make server rendering as fast as
 * possible" -- guides/query-retries), and the predicate here overrode it. With
 * the API responding 5xx, SSR waited for the three attempts with backoff (1 s,
 * 2 s, 4 s) before sending the error HTML. The browser retries on
 * hydration.
 *
 * Exported for testing.
 */
export function shouldRetryQuery(
  failures: number,
  error: Error,
  isServer: boolean,
): boolean {
  if (isServer) return false
  if (HTTPError.from(error)?.isServerError === false) return false

  return failures < 3
}

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        /**
         * With the `0` default every piece of data that came ready from the server is born stale
         * and is refetched as soon as the page hydrates; the first load pays for the
         * request twice. One minute is short enough not to hold
         * stale data and long enough to cover hydration.
         *
         * It was one hour, and one hour is plenty of time for the screen to show a
         * record someone else has already changed. Whoever needs another value
         * declares it in its own factory.
         */
        staleTime: 60 * 1000,
        /**
         * 401, 403, 404 and 422 do not change their answer on the third attempt; they only
         * delay the error message on screen. 5xx and network failure, which is what
         * `isServerError` covers, still deserve another chance; before it was
         * `retry: false`, and an API blip brought the screen down on the first one.
         *
         * The `instanceof` stays here despite `Register.defaultError`: that one
         * is a compile-time promise, and a bug's `TypeError` arrives just the same.
         */
        retry: (failures: number, error: Error): boolean =>
          shouldRetryQuery(failures, error, isServerRender()),
      },
    },
  })
}

/**
 * The browser cache.
 *
 * It exists because a tab has a single session, and because the few points outside
 * React that invalidate queries need to talk to the same cache the router uses.
 * On the server there is no singleton: see `getContext`.
 */
let browserClient: QueryClient | null = null

/**
 * The `QueryClient` that goes into the router context.
 *
 * This file does **not** provide anything: the one mounting `QueryClientProvider` is
 * `setupRouterSsrQueryIntegration` in `src/router.tsx`, which wraps the router's own
 * `Wrap`. Adding a provider by hand would create a second client, that
 * is, two caches, and the sidebar `useQuery` would read what `beforeLoad` did not
 * fill.
 *
 * **One instance per request on the server**, and never a module singleton:
 * there the module is shared by every visitor served at the same time,
 * and a module cache handed one user's rendered `/profile` to the
 * next; with a high `staleTime` that trapped `/` and the private route in a
 * redirect loop.
 */
export const getContext = createIsomorphicFn()
  .client((): RouterContext => {
    browserClient ??= createQueryClient()
    return { queryClient: browserClient }
  })
  .server((): RouterContext => ({ queryClient: createQueryClient() }))
