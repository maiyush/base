import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type { WorkspaceMemberInviteError } from './workspace-member.errors'

export type WorkspaceMemberProps = {
  readonly id: string
  readonly workspace: string
  readonly user: string
  groups: string[]
  invitedBy: string | null
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

export type WorkspaceMemberCreateInput = {
  readonly id: string
  readonly workspace: string
  readonly user: string
  readonly groups: ReadonlyArray<string>
  readonly invitedBy?: string | null
}

/**
 * The link between an account and a workspace. It has **no role field**:
 * being a member is the link, and the authority inside the workspace is the
 * closure of its `groups`.
 *
 * Its own aggregate, not part of `Workspace`: a membership is invited,
 * regrouped and removed on its own routes, and born by the account flows
 * (sign-up, user creation); a workspace has an unbounded number of them, and
 * nothing asks both to change in the same unit of work (`domain.md` §4). The
 * archive cascade is a bulk write of the repository, in the archive's
 * transaction.
 */
export class WorkspaceMember {
  private constructor(private readonly props: WorkspaceMemberProps) {}

  static create(input: WorkspaceMemberCreateInput): WorkspaceMember {
    return new WorkspaceMember({
      id: input.id,
      workspace: input.workspace,
      user: input.user,
      groups: [...input.groups],
      invitedBy: input.invitedBy ?? null,
      trashed: false,
      trashedAt: null,
      createdAt: null,
      updatedAt: null,
    })
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: WorkspaceMemberProps): WorkspaceMember {
    return new WorkspaceMember({ ...props, groups: [...props.groups] })
  }

  /**
   * Inviting again an account whose link is in the trash reuses the link: the
   * unique `(workspace, user)` index would refuse a second one. A live link
   * already makes the account a member.
   */
  reinvite(input: {
    readonly groups: ReadonlyArray<string>
    readonly invitedBy: string
  }): Either<WorkspaceMemberInviteError, WorkspaceMember> {
    if (!this.props.trashed) return left({ code: 'WORKSPACE_MEMBER_EXISTS' })

    this.props.groups = [...input.groups]
    this.props.invitedBy = input.invitedBy
    this.props.trashed = false
    this.props.trashedAt = null
    return right(this)
  }

  /**
   * Would `requested` change the authority of the member? Only a different
   * set does: the same groups in another order, or none requested, do not.
   */
  changesGroups(requested: ReadonlyArray<string>): boolean {
    if (requested.length === 0) return false
    const current = new Set(this.props.groups)
    return (
      requested.length !== current.size ||
      requested.some((id) => !current.has(id))
    )
  }

  regroup(groups: ReadonlyArray<string>): void {
    this.props.groups = [...groups]
  }

  remove(at: Date): void {
    this.props.trashed = true
    this.props.trashedAt = at
  }

  get id(): string {
    return this.props.id
  }

  get user(): string {
    return this.props.user
  }

  get groups(): ReadonlyArray<string> {
    return this.props.groups
  }

  snapshot(): Readonly<WorkspaceMemberProps> {
    return { ...this.props, groups: [...this.props.groups] }
  }
}
