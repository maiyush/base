import { WORKSPACE_TARGET } from '@lowcodejs/shared'
import type { User, Workspace, WorkspaceTarget } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

/**
 * Who may administer the workspace a route names by `:_id` (`backend.md`
 * §4.6): the record rule, `(actor, target)`.
 *
 * Only the current plane is administered, because only there the capability
 * resolved by the membership speaks of the workspace the route changes. The
 * instance MASTER administers any workspace. Everyone else is refused, and how
 * depends on what they see: a member of the target sees it (it is in their
 * workspace list) and gets the 403; whoever is not a member gets the same 404
 * as a missing workspace, so the id does not tell them it exists.
 */
@Service()
export default class WorkspacePolicy {
  constructor(
    private readonly authority: UserGroupAuthorityService,
    private readonly workspaceLookup: WorkspaceLookupService,
  ) {}

  async target(
    actor: User | null,
    workspace: Workspace | null,
  ): Promise<WorkspaceTarget> {
    if (!workspace) return WORKSPACE_TARGET.HIDDEN
    if (TenantScope.currentWorkspaceId() === workspace._id)
      return WORKSPACE_TARGET.ALLOWED

    // Instance MASTER, by the installation closure (`isMaster`), not by the
    // current plane: otherwise the MASTER of one workspace would pass as the
    // MASTER of the installation, the escalation this rule exists to close.
    if (await this.authority.isMaster(actor)) return WORKSPACE_TARGET.ALLOWED

    if (
      actor &&
      (await this.workspaceLookup.isMemberOf(actor._id, workspace._id))
    )
      return WORKSPACE_TARGET.FORBIDDEN

    return WORKSPACE_TARGET.HIDDEN
  }
}
