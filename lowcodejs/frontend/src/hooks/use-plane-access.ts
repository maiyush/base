import { useQuery } from '@tanstack/react-query'

import { profileQueryOptions } from '#/integrations/tanstack-query/queries/user'
import { groupsAllQueryOptions } from '#/integrations/tanstack-query/queries/user-group'
import { isMaster, isPrivileged } from '#/lib/permission'

type PlaneAccess = {
  /** Group closure of the current plane (ids), for the `GROUP` binding. */
  groupIds: Set<string>
  /** Closure capabilities (permission slugs), for action gating. */
  capabilities: Set<string>
  /** MASTER or ADMINISTRATOR: full access on the client (the backend reconfirms). */
  privileged: boolean
  /** MASTER, for the gates restricted to it. */
  master: boolean
  /**
   * Area capability, with the MASTER bypass; mirrors exactly the backend
   * `PermissionMiddleware(capability)` and the chat socket gate.
   *
   * It is `master`, not `privileged`: the backend bypasses only MASTER in both. Using
   * `privileged` here showed the button to ADMINISTRATOR and the API refused it
   * later; in the chat, the socket connected and dropped with "Você não tem
   * permissão".
   */
  can: (capability: string) => boolean
  isLoading: boolean
}

/**
 * The user's access **on the current plane**, as the server resolved it.
 *
 * The client recomputed this on its own, crossing `user.group`/`user.groups[]`, which
 * are **installation** refs, with `GET /user-group`, which returns the current
 * plane. Inside a workspace the two sets do not intersect: the
 * capabilities came out empty and no `GROUP` binding was satisfied, so the
 * workspace member lost buttons, fields and menus the API would allow. It did not
 * show up in manual testing because MASTER and ADMINISTRATOR escape through the
 * `isPrivileged` slug shortcut.
 *
 * `GET /profile` already resolves both sets on the right plane (`groupIds` and
 * `capabilities`), with the same closure `PermissionService` and `MenuService`
 * consult on the other side. Here it is only read.
 *
 * `privileged`/`master` still come from the account groups: MASTER and
 * ADMINISTRATOR **are** installation properties, not workspace ones; that is what
 * lets the super admin enter a workspace where they are not a member.
 */
export function usePlaneAccess(): PlaneAccess {
  const profile = useQuery(profileQueryOptions())
  const groups = useQuery(groupsAllQueryOptions())

  const groupIds = new Set(profile.data?.groupIds ?? [])

  const capabilities = new Set(profile.data?.capabilities ?? [])

  const privileged = isPrivileged(profile.data ?? null, groups.data ?? [])

  const master = isMaster(profile.data ?? null, groups.data ?? [])

  const can = (capability: string): boolean => {
    if (master) return true
    return capabilities.has(capability)
  }

  return {
    groupIds,
    capabilities,
    privileged,
    master,
    can,
    isLoading: profile.status === 'pending',
  }
}
