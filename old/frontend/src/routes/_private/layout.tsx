import { QueryErrorResetBoundary } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import {
  Outlet,
  createFileRoute,
  redirect,
  useMatches,
} from '@tanstack/react-router'
import React from 'react'
import { ErrorBoundary } from 'react-error-boundary'

import {
  Header,
  MAIN_CONTENT_ID,
  Sidebar,
  SkipLink,
} from '#/components/common/layout'
import { RouteError, RoutePending } from '#/components/common/route-status'
import { SidebarInset, SidebarProvider } from '#/components/ui/sidebar'
import { useMenuDynamic } from '#/hooks/use-menu-dynamic'
import { TABLET_BREAKPOINT, useIsBelow } from '#/hooks/use-mobile'
import { useSession } from '#/hooks/use-session'
import {
  HTTPError,
  HTTPErrorCode,
  HTTPStatus,
  dropActiveWorkspace,
} from '#/integrations/tanstack-query/http'
import {
  settingQueryOptions,
  setupStatusQueryOptions,
} from '#/integrations/tanstack-query/queries/setting'
import {
  accountsQueryOptions,
  profileQueryOptions,
} from '#/integrations/tanstack-query/queries/user'
import { isPublicTableViewPath, signInSearch } from '#/lib/public-table-route'
import { SETUP_STEP_LINKS } from '#/lib/setup-step-links'
import { writeWorkspaceCookie } from '#/lib/workspace-cookie'
import { m } from '#/paraglide/messages.js'

import { isUnauthorized, useLostSessionRedirect } from './-use-lost-session'

/** The backend rejected the `X-Workspace`, not the session. */
function isWorkspaceRejected(error: unknown): boolean {
  return (
    HTTPError.hasStatus(error, HTTPStatus.FORBIDDEN) ||
    HTTPError.hasCode(error, HTTPErrorCode.WORKSPACE_NOT_FOUND)
  )
}

/**
 * The session Setting, tolerant: its failure only propagates when it is the
 * rejected workspace (no membership or archived). The rest goes on with the default.
 */
async function querySettingTolerant(queryClient: QueryClient): Promise<void> {
  try {
    await queryClient.query({ ...settingQueryOptions(), staleTime: 'static' })
  } catch (error) {
    if (
      HTTPError.hasCode(error, HTTPErrorCode.NOT_A_WORKSPACE_MEMBER) ||
      HTTPError.hasCode(error, HTTPErrorCode.WORKSPACE_NOT_FOUND)
    ) {
      throw error
    }
  }
}

export const Route = createFileRoute('/_private')({
  component: PrivateLayout,
  pendingComponent: RoutePending,
  errorComponent: RouteError,
  ssr: 'data-only',
  beforeLoad: async ({ context, location }) => {
    const setupStatus = await context.queryClient.query({
      ...setupStatusQueryOptions(),
      staleTime: 'static',
    })

    if (!setupStatus.completed) {
      throw redirect(SETUP_STEP_LINKS[setupStatus.currentStep ?? 'admin'])
    }

    try {
      // Both seed the cache the whole tree reads: `/authentication/
      // accounts` resolves the active account from the cookies, `/profile` says who it is.
      // `query()` and not `prefetchQuery` because the first returns the
      // data **and propagates the error** — the second swallows both, and a guard that
      // swallows the 401 never fails.
      //
      // The Setting is awaited (in parallel) because the listings `beforeLoad`
      // reads `PAGINATION_PER_PAGE` from the cache: without waiting, on a hard load the
      // cache was still empty and the installation `perPage` did not apply. Its
      // failure is neither a session nor a screen failure: whoever does not read the Setting goes on
      // with the default. The exception is the rejected workspace: `/profile` and
      // `accounts` belong to the account and pass with any `X-Workspace`, and the
      // Setting is the only read here that checks the membership — a forged cookie
      // (or one of someone who left the workspace) landed on "Algo deu errado" on the
      // first listing instead of going back to the default plan.
      //
      // `Promise.all`, not await one by one: the Setting rejection would stay
      // without a handler while the other two are in flight.
      await Promise.all([
        context.queryClient.query({
          ...accountsQueryOptions(),
          staleTime: 'static',
        }),
        context.queryClient.query({
          ...profileQueryOptions(),
          staleTime: 'static',
        }),
        querySettingTolerant(context.queryClient),
      ])
    } catch (error) {
      // **Only 401 is a lost session.** Before, any failure fell into this block, and
      // it ends by clearing the cache and redirecting to sign-in. A 403
      // (a capability that does not exist in this workspace) or a 404
      // `WORKSPACE_NOT_FOUND` (stale workspace cookie) signed out a session
      // the backend still considers valid — and on the sign-in screen the same
      // request failed again, never saying why. An error that is not a
      // session error goes up to `errorComponent`, which at least shows what happened.
      // Stale workspace cookie (archived) or without membership (forged,
      // removed from the workspace): the session is valid, the workspace is not. Forgets the
      // workspace and reloads on the default plan — only once, because without a cookie
      // `dropActiveWorkspace` returns `false` and the error goes to the screen.
      if (isWorkspaceRejected(error) && dropActiveWorkspace()) {
        context.queryClient.clear()
        throw redirect({ href: location.href, reloadDocument: true })
      }

      if (!isUnauthorized(error)) throw error

      // The refresh lives inside `request()` and applies on both sides: if the
      // access token had expired, the renewal already happened before the error
      // got here. A 401 that reaches this point is a session that really
      // ended.

      context.queryClient.clear()

      // Allow public access to the table view routes
      // The component and the backend control it through visibility
      const isTableViewRoute = isPublicTableViewPath(location.pathname)
      if (isTableViewRoute) {
        return
      }

      // The workspace belongs to the lost session, and clearing it avoids a dead
      // end: the `activeWorkspaceSlug` cookie lasts a year and
      // `sessionStorage` survives the redirect, so the next account that
      // signed in on this tab would send the `X-Workspace` of a workspace where it may
      // not be a member — 403 on `/profile` and on `/authentication/accounts`,
      // which is **no longer** a lost session and would become a permanent error screen.
      //
      // **After the public early return, not before.** Clearing before
      // brought down the public table the user was viewing when the session
      // expired: without `X-Workspace` the request lands on the installation, which has kept
      // no table since migration 37.
      writeWorkspaceCookie(null)

      // The destination goes along: sign-in goes back to it (shared link).
      throw redirect({ to: '/', search: signInSearch(location.href) })
    }
  },
  head: () => ({
    meta: [{ name: 'robots', content: 'noindex, nofollow' }],
  }),
})

/**
 * Whether the sidebar stays collapsed on this screen, without touching the user preference.
 *
 * Collapses on focus routes (`staticData.focus`: detail, form, table
 * view) and below `lg` (tablet), where the expanded sidebar (256px) plus the
 * filters panel left the table with 186px. Before, each screen called `sidebar.setOpen(false)`
 * on entry, which wrote `sidebar_state=false` to the cookie: leaving through the
 * browser back, a link or the URL left the whole app without a sidebar.
 */
function useSidebarCollapsed(): boolean {
  const isFocusRoute = useMatches({
    select: (matches) =>
      matches.some((match) => match.staticData.focus === true),
  })
  const isTablet = useIsBelow(TABLET_BREAKPOINT)
  return isFocusRoute || isTablet
}

function DataErrorBoundary({
  children,
}: {
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary
          onReset={reset}
          fallbackRender={({ resetErrorBoundary }) => (
            <RouteError
              error={new Error(m.layout_load_data_error())}
              resetErrorBoundary={resetErrorBoundary}
            />
          )}
        >
          {children}
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  )
}

/** Screens without the header search field. */
const ROUTES_WITHOUT_SEARCH_INPUT: ReadonlyArray<RegExp> = [
  /^\/$/,
  /^\/dashboard$/,
  /^\/error-logs\/.+$/,
  /^\/groups\/.+$/,
  /^\/groups\/new$/,
  /^\/logs\/.+$/,
  /^\/menus\/.+$/,
  /^\/menus\/new$/,
  /^\/pages\/.+$/,
  /^\/profile$/,
  /^\/settings$/,
  /^\/tables\/[^/]+\/field\/.+$/,
  /^\/tables\/[^/]+\/field\/new$/,
  /^\/tables\/[^/]+\/row.*$/,
  /^\/tables\/[^/]+\/detail$/,
  /^\/tables\/[^/]+\/edit$/,
  /^\/tables\/[^/]+\/methods$/,
  /^\/users\/.+$/,
  /^\/users\/new$/,
  /^\/tables\/new$/,
  /^\/tools$/,
  /^\/tools\/.+\/.+$/,
  /^\/extensions$/,
]

function PrivateLayout(): React.JSX.Element {
  const { isAuthenticated } = useSession()
  const sidebarCollapsed = useSidebarCollapsed()
  useLostSessionRedirect(isAuthenticated)

  const { menu } = useMenuDynamic()

  if (!isAuthenticated) {
    return (
      <SidebarProvider>
        <SkipLink />
        <DataErrorBoundary>
          <div
            id={MAIN_CONTENT_ID}
            tabIndex={-1}
            className="flex flex-col h-dvh overflow-hidden px-4 sm:px-2 w-full"
          >
            <Header routesWithoutSearchInput={ROUTES_WITHOUT_SEARCH_INPUT} />
            <Outlet />
          </div>
        </DataErrorBoundary>
      </SidebarProvider>
    )
  }

  return (
    <SidebarProvider collapsed={sidebarCollapsed}>
      <SkipLink />
      <Sidebar menu={menu} />
      <SidebarInset
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        // Below `md` the listing lets the page grow (`ListShell`
        // `mobilePageScroll`), and this wrapper is what scrolls.
        className="relative flex flex-col h-dvh w-screen overflow-hidden max-md:overflow-y-auto flex-1 px-4 sm:px-2"
        data-testid="private-layout"
      >
        <Header routesWithoutSearchInput={ROUTES_WITHOUT_SEARCH_INPUT} />
        <DataErrorBoundary>
          <Outlet />
        </DataErrorBoundary>
      </SidebarInset>
    </SidebarProvider>
  )
}
