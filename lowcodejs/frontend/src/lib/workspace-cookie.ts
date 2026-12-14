/**
 * The active workspace.
 *
 * **It is not server data and it is not a store.** The workspace list comes from
 * `GET /workspaces` and lives in the TanStack Query cache like any other server
 * data; what is left here is a single thing (*which one is active*), and
 * it lives in a cookie read through `useSyncExternalStore`.
 *
 * A cookie, and not `localStorage`, because of SSR: it is the only channel the
 * browser sends along with the document, so it is how the plane crosses over. Without
 * it the server `request()` does not build the `X-Workspace` header, every route loader
 * fetches on the **installation** plane (which holds no domain data) and
 * the symptom is an empty list on every full load (F5, direct link).
 *
 * It is the same channel on both sides: `request()` reads from here in the browser and from the
 * incoming `Cookie` header on SSR, which is this same cookie forwarded.
 *
 * A scope consequence, and a real one: a cookie is per browser, not per tab.
 * Two tabs share the active workspace; switching in one switches the other. The
 * `sessionStorage` that gave per-tab scope was mirrored into this cookie
 * anyway, so one tab's SSR already came out in the workspace of the last one that
 * wrote it; what changes is that the inconsistency is no longer silent.
 */

import { createIsomorphicFn } from '@tanstack/react-start'

import { readCookie, writePreferenceCookie } from '#/lib/cookie'
import type { AdministratorWorkspaceShowResponse } from '@lowcodejs/shared'

/** Not httpOnly on purpose: the browser writes it (`lib/cookie.ts`). */
export const WORKSPACE_COOKIE = 'activeWorkspaceSlug'

/** Espelha `WORKSPACE_HEADER` do backend (`backend/app/hooks/workspace/workspace.service.ts`). */
export const WORKSPACE_HEADER = 'X-Workspace'

/** Workspace slug in a raw `Cookie` header (`document.cookie` or the request one). */
export function readWorkspaceSlugFromCookies(
  cookies: string | null | undefined,
): string | null {
  return readCookie(cookies, WORKSPACE_COOKIE)
}

/** Workspace slug stored in this browser, or `null`. */
export const readWorkspaceCookie = createIsomorphicFn()
  .client((): string | null => {
    return readWorkspaceSlugFromCookies(document.cookie)
  })
  .server((): string | null => null)

/**
 * The `useSyncExternalStore` subscribers.
 *
 * `document.cookie` emits no event at all, so the writer notifies. It is the same
 * arrangement as a store, except the value lives where SSR can reach it.
 */
const listeners = new Set<() => void>()

export function subscribeWorkspaceCookie(listener: () => void): () => void {
  listeners.add(listener)
  return (): void => {
    listeners.delete(listener)
  }
}

/**
 * Mirrors the active one into the cookie. `null` deletes it; it is the installation plane, where the
 * header must not go.
 */
export const writeWorkspaceCookie = createIsomorphicFn()
  .client((slug: string | null): void => {
    writePreferenceCookie(WORKSPACE_COOKIE, slug)
    for (const listener of listeners) listener()
  })
  .server((): void => {})

/**
 * The default workspace, falling back to the first in the list.
 *
 * The fallback covers whoever was invited only to specific workspaces and is not
 * a member of the default one: sending them to the installation would send them to a screen without
 * any data, which they do not even have the authority to administer.
 */
export function electDefaultWorkspace(
  workspaces: Array<AdministratorWorkspaceShowResponse>,
): AdministratorWorkspaceShowResponse | null {
  return (
    workspaces.find((workspace) => workspace.isDefault) ?? workspaces[0] ?? null
  )
}

/**
 * The "Voce entrou no ambiente X" notice of the `/w/<workspace>/...` link.
 *
 * The link switches the active workspace (cookie) and reloads the document; a toast
 * fired before the reload would die with it. The slug stays in
 * `sessionStorage` (per tab, and only until read) and whoever mounts after the
 * reload (the workspace picker) shows the notice once.
 *
 * Storage may fail (private tab, quota, blocking): without it there is just no
 * notice, the workspace switch goes on the same.
 */
const KEY = 'lowcodejs:workspace-entered-by-link'

export function markWorkspaceEnteredByLink(slug: string): void {
  try {
    window.sessionStorage.setItem(KEY, slug)
  } catch {
    // no storage, no notice
  }
}

export function consumeWorkspaceEnteredByLink(): string | null {
  try {
    const slug = window.sessionStorage.getItem(KEY)
    if (slug) window.sessionStorage.removeItem(KEY)
    return slug
  } catch {
    return null
  }
}
