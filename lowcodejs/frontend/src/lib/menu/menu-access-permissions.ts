import { AREA_CAPABILITY } from '#/lib/entity'
import { isMaster } from '#/lib/permission'
import type {
  AdministratorUserGroupShowResponse,
  AdministratorUserShowResponse,
} from '@lowcodejs/shared'

// System area routes -> required capability. Mirrors the backend
// enforcement (PermissionMiddleware per capability). Routes missing from this map do not
// require a capability (being authenticated is enough).
export const AREA_CAPABILITY_BY_ROUTE: Readonly<Record<string, string>> = {
  '/users': AREA_CAPABILITY.MANAGE_USERS,
  '/groups': AREA_CAPABILITY.MANAGE_USER_GROUPS,
  '/menus': AREA_CAPABILITY.MANAGE_MENU,
  '/settings': AREA_CAPABILITY.MANAGE_SETTINGS,
  '/tools': AREA_CAPABILITY.MANAGE_TOOLS,
  '/extensions': AREA_CAPABILITY.MANAGE_TOOLS,
  // Members have no route of their own: they are managed in the Sheet of the workspace's
  // own row, in `/workspaces`. The `/members` entry that existed here pointed
  // to a screen that was never created.
  '/workspaces': AREA_CAPABILITY.MANAGE_WORKSPACE,
}

/**
 * Post-login target when the menu has no first route of its own.
 *
 * Absolute: the user lands on the **installation**, which is the default plane. Entering a
 * workspace is an explicit action (switcher or `/w/<slug>/...` link), never the
 * automatic target of someone who just signed in.
 *
 * It was a `ROLE_DEFAULT_ROUTE` indexed by the main group slug; the four
 * roles pointed to the same `/tables`, so the map never decided anything and
 * the role derivation (which ignored `groups[]` and `encompasses`) could only get it wrong.
 * The real entry is chosen by the menu (`resolveInitialMenuRoute`); this
 * is the fallback.
 */
export const DEFAULT_ROUTE = '/tables'

/**
 * Entry link into a workspace: `/w/<slug>/<rest>`.
 *
 * It serves for **sharing** and for links that open in another tab: whoever receives it
 * lands on the right workspace even while in another. The entry route pins the workspace
 * and redirects to the unprefixed path. Internal navigation does not use this: it uses
 * the direct path. An empty slug is the installation, which has no prefix.
 */
export function workspaceHref(slug: string, path: string): string {
  if (!slug) return path
  return `/w/${encodeURIComponent(slug)}${path}`
}

export function hasAreaCapability(
  capabilities: ReadonlyArray<string> | undefined,
  capability: string,
): boolean {
  if (!capabilities) return false
  return capabilities.includes(capability)
}

/**
 * Access to a system area. Mirrors the backend `PermissionMiddleware`, which
 * lets **MASTER** through before looking at the capability.
 *
 * Without this bypass the sidebar hid areas the API already allowed: a MASTER whose
 * group did not have the new permission (`MANAGE_WORKSPACE`, for example) did not see the
 * item nor could open the route, even though the endpoint responded normally.
 *
 * It is `isMaster`, not `isPrivileged`: ADMINISTRATOR only has `MANAGE_USERS` and
 * `MANAGE_MENU`, so letting it through here would open Groups, Settings, Tools
 * and Workspaces in the interface for the API to refuse right after; the screen opens, the button
 * shows up and the action comes back 403.
 *
 * `allGroups` may come empty in `beforeLoad`, where the full group list
 * has not loaded yet: `isMaster` has a fast path through the slugs already populated in
 * `user.group`/`user.groups` and only needs the list for the transitive closure.
 */
export function canAccessArea(
  user: AdministratorUserShowResponse | null | undefined,
  allGroups: Array<AdministratorUserGroupShowResponse>,
  capability: string,
): boolean {
  if (isMaster(user ?? null, allGroups)) return true
  return hasAreaCapability(user?.capabilities, capability)
}

// Capability required by a concrete route (exact match or by segment
// prefix, e.g. '/users/123' inherits the '/users' rule). Returns null when the
// route requires no capability.
function requiredCapabilityForRoute(route: string): string | null {
  for (const [pattern, capability] of Object.entries(
    AREA_CAPABILITY_BY_ROUTE,
  )) {
    if (route === pattern) return capability
    if (route.startsWith(`${pattern}/`)) return capability
  }
  return null
}

// Navigation access by capability (not by legacy role). The backend remains
// the source of truth; this is the client-side hint for the sidebar/guards.
export function canAccessRoute(
  capabilities: ReadonlyArray<string> | undefined,
  route: string,
): boolean {
  const required = requiredCapabilityForRoute(route)
  if (!required) return true
  return hasAreaCapability(capabilities, required)
}
