import { useQuery } from '@tanstack/react-query'
import { getRouteApi, useNavigate } from '@tanstack/react-router'
import React from 'react'

import { RoutePending } from '#/components/common/route-status'
import { useSession } from '#/hooks/use-session'
import { workspacesQueryOptions } from '#/integrations/tanstack-query/queries/workspace'
import {
  markWorkspaceEnteredByLink,
  readWorkspaceCookie,
  writeWorkspaceCookie,
} from '#/lib/workspace-cookie'

import { normalizeSplatPath } from './shared-link-path'

const route = getRouteApi('/_private/w/$workspace/$/')

/**
 * Pins the link workspace and moves on to the real route. Runs only in the browser: it is
 * what writes `document.cookie` and reloads (see the route comment).
 */
export function WorkspaceEntry(): React.JSX.Element {
  const { workspace, _splat } = route.useParams()
  const navigate = useNavigate()
  const user = useSession().user
  const isAuthenticated = Boolean(user)

  // Only a signed-in user has a list to check membership against. The anonymous one goes
  // straight on: the backend decides, through the table bindings, what they can see.
  const workspaces = useQuery({
    ...workspacesQueryOptions(),
    enabled: isAuthenticated,
  })

  React.useEffect(() => {
    // A list that did not load: waiting for `data` left the screen pending
    // forever. With no way to check membership, the destination is the same as for whoever
    // is not a member -- the default route, in the workspace that was already active.
    if (isAuthenticated && workspaces.isError) {
      void navigate({ to: '/tables', replace: true })
      return
    }
    if (isAuthenticated && !workspaces.data) return

    // `window.location.search` and not the validated `search`: the real route may
    // have filters this one does not know, and they need to get there whole.
    const rest = `/${normalizeSplatPath(_splat)}${window.location.search}`

    // An unknown slug and a slug without membership land in the same place: telling
    // them apart would tell a non-member that the workspace exists. The destination
    // is the default route, in the workspace the user already had active.
    if (workspaces.data) {
      const isMember = workspaces.data.some((item) => item.slug === workspace)
      if (!isMember) {
        void navigate({ to: '/tables', replace: true })
        return
      }
    }

    // Already being in the link workspace switches no plan: nothing to invalidate,
    // and the router redirect is enough. `href` and not `to`: the path comes from the pasted
    // URL, so there is no typed route to match at compile time.
    if (readWorkspaceCookie() === workspace) {
      void navigate({ href: rest, replace: true })
      return
    }

    writeWorkspaceCookie(workspace)
    // The switch is silent (hard reload): the selector notifies after it.
    markWorkspaceEnteredByLink(workspace)

    // Hard reload for the same reason as the switcher (`hooks/use-workspace-switch.
    // tsx`): the already loaded cache belongs to the previous plan, and
    // `queryClient.clear()` does not notify the mounted observers — they would keep
    // showing the workspace the user left. `replace` so the pasted link does not
    // stay in the history.
    window.location.replace(rest)
  }, [
    _splat,
    isAuthenticated,
    navigate,
    workspace,
    workspaces.data,
    workspaces.isError,
  ])

  return <RoutePending />
}
