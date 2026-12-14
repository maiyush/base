import type { WorkspaceMember as WorkspaceMemberRecord } from '@lowcodejs/shared'

import type { WorkspaceMember } from '#domain/workspace-member/workspace-member.entity'

/**
 * A new link between an account and a workspace. It comes as input, and not
 * as the entity, because the provisioning of a workspace (a service, which
 * does not import the domain) enrolls the owner too.
 */
export type WorkspaceEnrollment = {
  readonly workspace: string
  readonly user: string
  readonly groups: ReadonlyArray<string>
  readonly invitedBy?: string
}

/**
 * The memberships of every workspace (`domain.md` §5). `WorkspaceMember` is
 * not a scoped model: a membership is read from outside its workspace (the
 * route names a workspace that may not be the request's), so every method
 * carries the workspace in its criteria. Writing paths take and return the
 * entity; the views (`WorkspaceMemberRecord`) come with the groups, and their
 * permissions, loaded. "Active" leaves the trash out.
 */
export abstract class WorkspaceMemberRepository {
  abstract enroll(enrollment: WorkspaceEnrollment): Promise<WorkspaceMember>

  /** The link of the account in the workspace, trash included. */
  abstract findOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null>

  abstract findActiveOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null>

  abstract listActiveOf(workspaceId: string): Promise<WorkspaceMember[]>

  /**
   * Writes the link's state; the entity as written, or `null` when the
   * document is gone.
   */
  abstract save(member: WorkspaceMember): Promise<WorkspaceMember | null>

  /** The link as a response shows it, trash included. */
  abstract detail(id: string): Promise<WorkspaceMemberRecord | null>

  abstract activeDetailOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberRecord | null>

  /**
   * The members of the workspace as the listing shows them, with the lean
   * account (`name`, `email`). A link whose account is gone or in the trash is
   * not a member and stays out.
   */
  abstract listActiveView(workspaceId: string): Promise<WorkspaceMemberRecord[]>

  abstract activeUserIdsOf(workspaceId: string): Promise<string[]>

  /** The accounts that are members of the workspace through these groups. */
  abstract activeUserIdsInGroups(
    workspaceId: string,
    groupIds: ReadonlyArray<string>,
  ): Promise<string[]>

  /** The workspaces the account is a member of. */
  abstract activeWorkspaceIdsOf(userId: string): Promise<string[]>

  abstract isActiveMember(userId: string, workspaceId: string): Promise<boolean>

  /** Is the account a member of any workspace besides this one? */
  abstract isActiveMemberElsewhere(
    userId: string,
    workspaceId: string,
  ): Promise<boolean>

  /** Does any live link (of any workspace) use the group? */
  abstract groupHasActiveMembers(groupId: string): Promise<boolean>

  /** Sends the live links of the workspace to the trash at `at`. */
  abstract archiveAllOf(workspaceId: string, at: Date): Promise<void>

  /**
   * Brings back the links of the workspace trashed at `since` or later: the
   * ones its archive carried. A link removed before stays removed.
   */
  abstract restoreArchivedOf(workspaceId: string, since: Date): Promise<void>

  /** Deletes every link of the workspace for good. */
  abstract deleteAllOf(workspaceId: string): Promise<void>

  /** Deletes for good every link of these accounts. */
  abstract deleteOfUsers(userIds: ReadonlyArray<string>): Promise<void>
}
