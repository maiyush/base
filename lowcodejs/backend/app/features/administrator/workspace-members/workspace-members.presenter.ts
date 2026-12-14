import type { WorkspaceMember } from '@lowcodejs/shared'

/**
 * Membership read models → the response shapes of the member actions. Field
 * by field: a column added to the document is not published until it is
 * named here.
 */
export class WorkspaceMemberPresenter {
  static show(member: WorkspaceMember): WorkspaceMember {
    return {
      _id: member._id,
      workspace: member.workspace,
      user: member.user,
      groups: member.groups,
      invitedBy: member.invitedBy,
      trashed: member.trashed,
      trashedAt: member.trashedAt,
      createdAt: member.createdAt,
      updatedAt: member.updatedAt,
    }
  }

  static list(members: ReadonlyArray<WorkspaceMember>): {
    data: WorkspaceMember[]
  } {
    return {
      data: members.map((member) => WorkspaceMemberPresenter.show(member)),
    }
  }
}
