import * as React from 'react'

import { useSessionQuery } from '#/hooks/use-session'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import {
  readWorkspaceCookie,
  subscribeWorkspaceCookie,
} from '#/lib/workspace-cookie'
import type { AdministratorWorkspaceShowResponse } from '@lowcodejs/shared'

/**
 * Slug of the active workspace, reactive.
 *
 * `''` means **installation** and is a legitimate value, not "I do not know yet". On
 * the server it returns `''` because `document` does not exist there, and it is not missed:
 * on SSR the header is built by `request()`, reading the incoming cookie.
 */
export function useWorkspaceSlug(): string {
  return React.useSyncExternalStore(
    subscribeWorkspaceCookie,
    () => readWorkspaceCookie() ?? '',
    () => '',
  )
}

/**
 * The workspace list, only with a session: the anonymous visitor does not list workspaces (401), and
 * after sign-out the recreated query went out without a session.
 */
function useWorkspaceList():
  Array<AdministratorWorkspaceShowResponse> | undefined {
  return useSessionQuery(workspacesQueryOptions()).data
}

/**
 * The whole active workspace, not only the slug.
 *
 * The slug is what crosses to the server (it goes in the header), but the
 * screens need the document: the `_id` for the sockets handshake, the `name`
 * for the switcher. It comes from where server data lives: the **same factory**
 * the switcher and `beforeLoad` use, so the key matches byte by byte and this reads
 * from an already warm cache.
 *
 * Joining here, and not keeping the whole document in a store, is what prevents the
 * third copy: if the server renames a workspace, the list updates and this
 * comes along. A store would keep the old name until someone remembered to sync.
 *
 * `null` = installation, or list not loaded yet. Both lead to the
 * same place for the caller: no workspace, no header.
 */
export function useActiveWorkspace(): AdministratorWorkspaceShowResponse | null {
  const slug = useWorkspaceSlug()
  const workspaces = useWorkspaceList()

  if (!slug) return null

  return workspaces?.find((workspace) => workspace.slug === slug) ?? null
}

/**
 * The workspace for the sockets handshake, and whether it is already resolved.
 *
 * `useActiveWorkspace` returns `null` both on the installation and with the list
 * still loading, and `_private` is `ssr: 'data-only'`: the list arrives after
 * the first render. The sockets connected with `workspace: ''` and reconnected
 * when the id arrived; the first one was closed mid-upgrade ("WebSocket
 * is closed before the connection is established" in the console). With an active
 * slug, `ready` only becomes `true` when the list has loaded.
 */
export function useSocketWorkspace(): { workspaceId: string; ready: boolean } {
  const slug = useWorkspaceSlug()
  const workspaces = useWorkspaceList()

  if (!slug) return { workspaceId: '', ready: true }
  if (!workspaces) return { workspaceId: '', ready: false }

  const active = workspaces.find((workspace) => workspace.slug === slug)
  return { workspaceId: active?._id ?? '', ready: true }
}
