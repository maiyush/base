import type { Workspace, WorkspaceMember } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'

/**
 * Raw read of workspace and membership, **without policy**.
 *
 * Outside the facade because of the DI graph: `WorkspaceService` injects
 * `UserGroupService`, so `user-group/` cannot inject the Workspace
 * facade -- it would close UserGroup -> Workspace -> UserGroup, which
 * `fastify-decorators` resolves as a silent `undefined` injection. The same
 * escape as `relationship-deletion/`,
 * `notification/{kanban-comment-mention,row-member-notification}` and
 * `workspace-clone/`: a public sub-service, out of the facade's constructor.
 *
 * That is why it injects only the two repositories, which inject nothing. It
 * keeps the contract while the policies still ask it (the known violations of
 * `.dependency-cruiser-known-violations.json`): taking the query out of
 * `UserPolicy` and `WorkspacePolicy` is what lets it go.
 */
@Service()
export default class WorkspaceLookupService {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly members: WorkspaceMemberRepository,
  ) {}

  /** The `id` environment, even if archived. `null` if it does not exist. */
  async findById(id: string): Promise<Workspace | null> {
    return this.workspaces.detail(id)
  }

  /** The **active** `id` environment, or `null`. */
  async findActiveById(id: string): Promise<Workspace | null> {
    return this.workspaces.activeDetail(id)
  }

  /** The active `slug` environment, or `null`. */
  async findActiveBySlug(slug: string): Promise<Workspace | null> {
    return this.workspaces.activeDetailBySlug(slug)
  }

  /** The active membership of `userId` in `workspaceId`, or `null`. */
  async findMembership(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null> {
    // The view loads the groups and the permissions: the member's capability
    // closure comes from here.
    return this.members.activeDetailOf(workspaceId, userId)
  }

  /**
   * `userId` is an active member of `workspaceId`, whatever the current plane.
   * The question is about a workspace that may not be the one of the request.
   */
  async isMemberOf(userId: string, workspaceId: string): Promise<boolean> {
    return this.members.isActiveMember(userId, workspaceId)
  }

  /** Is `userId` a member of some environment besides `workspaceId`? */
  async isMemberElsewhere(
    userId: string,
    workspaceId: string,
  ): Promise<boolean> {
    return this.members.isActiveMemberElsewhere(userId, workspaceId)
  }

  /** Does any membership (of any environment) use the group? */
  async groupHasMembers(groupId: string): Promise<boolean> {
    return this.members.groupHasActiveMembers(groupId)
  }

  /** Ids of the accounts that are members of `workspaceId` through any of these groups. */
  async memberIdsInGroups(
    workspaceId: string,
    groupIds: string[],
  ): Promise<string[]> {
    return this.members.activeUserIdsInGroups(workspaceId, groupIds)
  }
}
