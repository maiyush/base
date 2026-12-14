import { useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  DefaultError,
  QueryKey,
  UseQueryOptions,
  UseQueryResult,
} from '@tanstack/react-query'

import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import {
  accountsQueryOptions,
  getSessionUser,
  profileQueryOptions,
} from '#/integrations/tanstack-query/queries/user'
import type { AdministratorUserShowResponse } from '@lowcodejs/shared'

export type Session = {
  /** Who is signed in, or `null` for an anonymous visitor. */
  user: AdministratorUserShowResponse | null
  isAuthenticated: boolean
  /** The accounts authenticated in this browser: the profile footer picker. */
  accounts: Array<AdministratorUserShowResponse>
  activeAccountId: string | null
}

/**
 * The session.
 *
 * **There is no authentication store in this repository, and that is a decision.** Who
 * is signed in is server data, and server data lives in the TanStack
 * Query cache. The store that existed here mirrored two endpoints
 * (`GET /profile` and `GET /authentication/accounts`), synced by hand, and that
 * sync was the source of two classes of bugs: one visitor's identity
 * leaking into another's render on SSR (a module variable shared by the
 * Nitro process) and a cached profile surviving logout.
 *
 * Both queries are **the same factories** the `_private` `beforeLoad`
 * uses, so the key matches byte by byte and this hook reads from the cache the guard already
 * filled, without a second request.
 *
 * `enabled` off when there is no seeded session: this layout also renders
 * for an anonymous visitor on a public table, and letting the queries fetch on their
 * own fires two 401s per pageview there.
 */
export function useSession(): Session {
  const queryClient = useQueryClient()
  const hasSession = Boolean(getSessionUser(queryClient))

  const { data: profile } = useQuery({
    ...profileQueryOptions(),
    enabled: hasSession,
  })

  const { data: accounts } = useQuery({
    ...accountsQueryOptions(),
    enabled: hasSession,
  })

  return {
    user: profile ?? null,
    isAuthenticated: Boolean(profile),
    accounts: accounts?.accounts ?? [],
    activeAccountId: accounts?.activeAccountId ?? null,
  }
}

/**
 * `useQuery` only with a session: the anonymous visitor of a public table does not read
 * menus or active extensions, and its fetch only produced 401.
 */
export function useSessionQuery<
  TQueryFnData,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UseQueryOptions<TQueryFnData, DefaultError, TData, TQueryKey>,
): UseQueryResult<TData, DefaultError> {
  const { isAuthenticated } = useSession()
  return useQuery({ ...options, enabled: isAuthenticated })
}

/**
 * Is the extension active on the current plane?
 *
 * For whoever calls a plugin route directly, outside an `ExtensionSlot`: with
 * the plugin inactive the API responds 404 `EXTENSION_NOT_ACTIVE`, and the screen made
 * the request on every open only to discard it.
 *
 * With the list still loading it answers `false`: on a hard load the list arrives
 * after the form, and answering `true` there fired the inactive plugin route
 * anyway (404 in the console). The caller treats `false` as "no
 * rule" and refetches when the list confirms the extension is active.
 *
 * An anonymous visitor answers `false`: they do not read `/extensions/active` and the
 * plugin does not apply to them. A failure reading the list answers `true`: the
 * request goes out as before and the 404 is still handled by the caller.
 */
export function useExtensionActive(extensionId: string): boolean {
  const isAuthenticated = useSession().isAuthenticated
  const active = useSessionQuery(activeExtensionsQueryOptions())

  // A visitor does not read `/extensions/active` and gets no plugin (AUTH-09b): without
  // this the public form called the inactive plugin route and got 404.
  if (!isAuthenticated) return false
  if (active.status === 'pending') return false
  if (!active.data) return true
  return active.data.some((extension) => extension.extensionId === extensionId)
}
