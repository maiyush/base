import type { QueryClient } from '@tanstack/react-query'
import { redirect } from '@tanstack/react-router'

import { HTTPError, HTTPStatus } from '#/integrations/tanstack-query/http'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { getSessionUser } from '#/integrations/tanstack-query/queries/user'
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { TABLE_PERMISSION } from '#/lib/entity'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import {
  DEFAULT_ROUTE,
  canAccessArea,
} from '#/lib/menu/menu-access-permissions'
import { isMaster, isPrivileged } from '#/lib/permission'
import { canTableAction } from '#/lib/table-access'
import type { TableAccess, TableAction } from '#/lib/table-access'

/**
 * Where whoever fails the guard goes. `/workspaces` lives outside the workspace
 * tree and sends to the root; the rest goes back to `DEFAULT_ROUTE`.
 */
type GuardTarget = typeof DEFAULT_ROUTE | '/'

/**
 * The area guard of a privileged route.
 *
 * **It is not an authorization boundary**, and the TanStack Router docs are explicit
 * about it: "a route guard is not a data authorization boundary". The whole
 * bundle is already in the browser, and whoever decides whether the data goes out is the backend, on every
 * request. This is defense in depth: it takes out of the way the screen the account
 * should not open, and prevents its `loader` from fetching configuration the
 * API will refuse anyway.
 *
 * Every area route goes through here (list, detail and create), and the
 * history ones through `requirePrivileged`: the rule has a single owner, instead of thirteen
 * inline copies.
 */
export function requireAreaCapability(
  queryClient: QueryClient,
  capability: string,
  to: GuardTarget = DEFAULT_ROUTE,
): void {
  const user = getSessionUser(queryClient)
  if (canAccessArea(user, [], capability)) return

  throw redirect({ to })
}

/**
 * The guard of the areas without their own capability (`/logs`, `/error-logs`): only a
 * privileged account gets in. Same ruler as the backend (`RoleMiddleware`), and the same
 * caveat as `requireAreaCapability`: it is not an authorization boundary.
 */
export function requirePrivileged(queryClient: QueryClient): void {
  const user = getSessionUser(queryClient)
  if (isPrivileged(user, [])) return

  throw redirect({ to: DEFAULT_ROUTE })
}

/**
 * The guard of the MASTER-only screens (`RoleMiddleware` on the backend): the
 * user metadata groups. Same caveat as `requireAreaCapability` -- it is not an
 * authorization boundary.
 */
export function requireMaster(queryClient: QueryClient): void {
  const user = getSessionUser(queryClient)
  if (isMaster(user, [])) return

  throw redirect({ to: DEFAULT_ROUTE })
}

/**
 * The user's access on the current plane, read from the cache `_private/layout`
 * already filled. It is the out-of-render version of `usePlaneAccess`, with the same
 * keys; that is why there is no request here at all.
 */
function planeAccess(queryClient: QueryClient): TableAccess {
  const user = getSessionUser(queryClient)
  const groups =
    queryClient.getQueryData(groupsAllQueryOptions().queryKey) ?? []

  return {
    userId: user?._id,
    groupIds: new Set(user?.groupIds ?? []),
    capabilities: new Set(user?.capabilities ?? []),
    privileged: isPrivileged(user, groups),
  }
}

/**
 * The guard of the table configuration routes.
 *
 * Same caveat as `requireAreaCapability`: it is not an authorization boundary.
 * It is worth it anyway because these routes **load configuration** in the
 * `loader` (`methods.*.code` is the code that runs on the server), and without a guard
 * the screen fetches before knowing whether it may.
 *
 * The table is ensured here, and not awaited from the `loader`: `beforeLoad` runs
 * before it. Since it is the same `queryOptions` as the `loader`, the fetch happens only
 * once.
 */
export async function requireTableAction(
  queryClient: QueryClient,
  slug: string,
  action: TableAction,
): Promise<void> {
  // 404 becomes "Página não encontrada": as an error, on SSR it was 500 and "Algo deu
  // errado" on every table configuration route. The API responds 404
  // both to a slug that does not exist and to a private table for someone who cannot
  // reach it through any action (uniform 404, `backend.md` §4.6).
  // 403 (the table is seen, reading it is not) is the same answer as "cannot":
  // it goes back to the initial route. As an error, it bubbled up to SSR as 500 and "Algo deu
  // errado".
  let table
  try {
    table = await loadOrNotFound(
      queryClient.query({ ...tableQueryOptions(slug), staleTime: 'static' }),
    )
  } catch (error) {
    if (HTTPError.hasStatus(error, HTTPStatus.FORBIDDEN)) {
      throw redirect({ to: DEFAULT_ROUTE })
    }
    throw error
  }

  if (canTableAction(table, planeAccess(queryClient), action)) return

  throw redirect({ to: DEFAULT_ROUTE })
}

/**
 * The guard of the routes that create tables in bulk (`schema-import`,
 * `import-file`). There is no table to query: what decides is the global
 * capability, as in `usePermission`.
 */
export function requireCreateTable(queryClient: QueryClient): void {
  const access = planeAccess(queryClient)

  if (access.privileged) return
  if (access.capabilities.has(TABLE_PERMISSION.CREATE_TABLE)) return

  throw redirect({ to: DEFAULT_ROUTE })
}
