import { useState } from 'react'

import { writeWorkspaceCookie } from '#/lib/workspace-cookie'
import type { AdministratorWorkspaceShowResponse } from '@lowcodejs/shared'

/**
 * Switches the active plane. `null` goes back to the installation administration.
 *
 * **A hard document reload, not a router navigation.** Every byte that is
 * loaded (TanStack Query cache, component state, connected socket)
 * belongs to the previous plane, and `queryClient.clear()` cannot handle that: it
 * destroys the queries and notifies **only the cache listeners**, never the mounted
 * observers (`queryCache.remove` → `query.destroy()`). Every `useQuery` living
 * outside a route loader stayed stuck on a destroyed query, still showing the
 * plane the user had just left: the dynamic menus and the extensions
 * (`use-menu-dynamic.tsx`), the notifications bell, the group closure of
 * `usePlaneAccess` and this switcher's own list. It was the old menu that
 * survived the switch.
 *
 * Refilling three queries by hand did not reach the other observers (`fetchQuery`
 * creates a new `Query` object, and the orphan observer stays on the destroyed one), and
 * stamping the plane in every `queryKey` would be paying a lot for the same effect the
 * browser delivers for free.
 *
 * It is the same reasoning as the 401 without renewal in `integrations/tanstack-query/
 * http.ts`: when the whole context dies, the document is what remounts.
 */
export function useWorkspaceSwitch(): {
  switchWorkspace: (
    workspace: AdministratorWorkspaceShowResponse | null,
  ) => void
  isSwitching: boolean
} {
  const [isSwitching, setIsSwitching] = useState(false)

  const switchWorkspace = (
    workspace: AdministratorWorkspaceShowResponse | null,
  ): void => {
    setIsSwitching(true)

    // The cookie before navigation: it is what SSR reads to build the
    // `X-Workspace` header of the new load.
    writeWorkspaceCookie(workspace?.slug ?? null)

    window.location.assign('/tables')
  }

  return { switchWorkspace, isSwitching }
}
