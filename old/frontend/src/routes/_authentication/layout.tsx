import type { QueryClient } from '@tanstack/react-query'
import {
  Outlet,
  createFileRoute,
  isRedirect,
  redirect,
} from '@tanstack/react-router'

import { AuthShell } from '#/components/common/auth-shell'
import { HTTPError } from '#/integrations/tanstack-query/http'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { setupStatusQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import {
  accountsQueryOptions,
  profileQueryOptions,
} from '#/integrations/tanstack-query/queries/user'
import { resolveInitialMenuRoute } from '#/lib/menu/initial-menu-route'
import { DEFAULT_ROUTE } from '#/lib/menu/menu-access-permissions'
import { isRecord } from '#/lib/payload-guard'
import { SETUP_STEP_LINKS } from '#/lib/setup-step-links'

/**
 * How long a 401/403 from `accounts` counts as "anonymous" without asking
 * again. The `catch` below already treats any failure of it as "stay on sign-in".
 */
const ANONYMOUS_PROBE_TTL_MS = 10_000

function isRecentAnonymous(queryClient: QueryClient): boolean {
  const state = queryClient.getQueryState(accountsQueryOptions().queryKey)
  if (state?.status !== 'error') return false
  const error = HTTPError.from(state.error)
  if (!error) return false
  if (error.status !== 401 && error.status !== 403) return false
  return Date.now() - state.errorUpdatedAt < ANONYMOUS_PROBE_TTL_MS
}

export const Route = createFileRoute('/_authentication')({
  beforeLoad: async ({ context, location, preload }) => {
    // The hover preload on a link between public screens ran this guard, and the
    // click ran it again: setup/status, accounts and profile twice.
    if (preload) return

    const isResetPassword =
      location.pathname === '/forgot-password/reset-password'
    const isAddingAccount =
      isRecord(location.search) && location.search.addAccount !== undefined

    if (isResetPassword) return

    // Fresh for 1 s when the installation is ready: sign-up -> success ->
    // sign-in are back-to-back navigations, and each beforeLoad refetched the status GET
    // (AUTH-04). An incomplete status is always re-read, as in the setup layout.
    const setupStatus = await context.queryClient.query({
      ...setupStatusQueryOptions(),
      staleTime: (query) => {
        if (query.state.data?.completed) return 1_000
        return 0
      },
    })

    if (!setupStatus.completed) {
      const step = setupStatus.currentStep ?? 'admin'
      throw redirect(SETUP_STEP_LINKS[step])
    }

    if (isAddingAccount) return

    // The anonymous user just got 401/403 on `accounts`: it is the same answer, and
    // fetching again on every switch between public screens repeated the GET (and the
    // `refresh-token` behind it) within a second (AUTH-04). An error does not
    // stay as data in the cache, so `query()` was not enough.
    if (isRecentAnonymous(context.queryClient)) return

    try {
      // Same precondition as `_private`: it requires `accounts` **and** `profile`.
      // While here `profile` was enough, a failure only on `accounts` was enough
      // for the loop: `_private` kicked to `/`, and from here the profile alone
      // kicked back to the private route, forever. Symmetric
      // guards make that loop impossible.
      await context.queryClient.query({
        ...accountsQueryOptions(),
        staleTime: 'static',
      })

      const user = await context.queryClient.query({
        ...profileQueryOptions(),
        staleTime: 'static',
      })
      if (user) {
        const menus = await context.queryClient.query(menusAllQueryOptions())
        const initialRoute = resolveInitialMenuRoute(menus)

        if (initialRoute?.type === 'external') {
          throw redirect({ href: initialRoute.href })
        }

        // No prefix: whoever signs in lands on the **installation**. Entering a workspace is an
        // explicit action, through the switcher or a `/w/<slug>/...` link.
        throw redirect({ href: initialRoute?.path ?? DEFAULT_ROUTE })
      }
    } catch (e) {
      // `redirect()` returns a `Response` with the options in `.options`; never
      // an object with `to` at the root. The old check (`'to' in e`) was always
      // false, so this catch swallowed **every** redirect from here: whoever was already
      // signed in kept seeing the sign-in screen. Use `isRedirect`.
      if (isRedirect(e)) throw e
    }
  },
  component: () => (
    <div data-testid="auth-layout">
      <AuthShell>
        <Outlet />
      </AuthShell>
    </div>
  ),
})
