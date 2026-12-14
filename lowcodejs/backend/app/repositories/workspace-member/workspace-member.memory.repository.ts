import type {
  Group,
  UserRef,
  WorkspaceMember as WorkspaceMemberRecord,
  Merge,
} from '@lowcodejs/shared'

import type { WorkspaceMemberProps } from '#domain/workspace-member/workspace-member.entity'
import { WorkspaceMember } from '#domain/workspace-member/workspace-member.entity'

import type { WorkspaceEnrollment } from './workspace-member.repository'
import { WorkspaceMemberRepository } from './workspace-member.repository'

/** An account as the member listing reads it, with the trash flag. */
export type WorkspaceMemberAccount = Merge<UserRef, { trashed: boolean }>

/**
 * What the views load from the other aggregates: the groups (with their
 * permissions) and the lean accounts. The Mongo implementation reads them from
 * their collections; here the spec hands them in.
 */
export type WorkspaceMemberCatalog = {
  readonly groups?: ReadonlyArray<Group>
  readonly accounts?: ReadonlyArray<WorkspaceMemberAccount>
}

/**
 * `WorkspaceMemberRepository` over a `Map`, for the use-case unit specs
 * (`domain.md` §5.3). Every write and read goes through `structuredClone`, so
 * a spec never changes the "database" by reference.
 */
export class WorkspaceMemberMemoryRepository extends WorkspaceMemberRepository {
  private readonly rows = new Map<string, WorkspaceMemberProps>()
  private sequence = 0

  constructor(private readonly catalog: WorkspaceMemberCatalog = {}) {
    super()
  }

  async enroll(enrollment: WorkspaceEnrollment): Promise<WorkspaceMember> {
    // The unique `(workspace, user)` index of the collection.
    if (
      this.all().some(
        (row) =>
          row.workspace === enrollment.workspace &&
          row.user === enrollment.user,
      )
    )
      throw new Error('E11000 duplicate key: workspace_1_user_1')

    this.sequence += 1
    const member = WorkspaceMember.create({
      ...enrollment,
      id: this.sequence.toString(16).padStart(24, '0'),
    })
    const now = new Date()
    this.rows.set(member.id, {
      ...structuredClone(member.snapshot()),
      createdAt: now,
      updatedAt: now,
    })
    return this.restored(member.id)
  }

  async findOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null> {
    return this.entity(
      this.all().find(
        (row) => row.workspace === workspaceId && row.user === userId,
      ),
    )
  }

  async findActiveOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null> {
    return this.entity(this.activeOf(workspaceId, userId))
  }

  async listActiveOf(workspaceId: string): Promise<WorkspaceMember[]> {
    return this.liveIn(workspaceId).map((row) =>
      WorkspaceMember.restore(structuredClone(row)),
    )
  }

  async save(member: WorkspaceMember): Promise<WorkspaceMember | null> {
    const stored = this.rows.get(member.id)
    if (!stored) return null
    const state = member.snapshot()
    let invitedBy = stored.invitedBy
    if (state.invitedBy !== null) invitedBy = state.invitedBy
    this.rows.set(member.id, {
      ...stored,
      groups: [...state.groups],
      invitedBy,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      updatedAt: new Date(),
    })
    return this.restored(member.id)
  }

  async detail(id: string): Promise<WorkspaceMemberRecord | null> {
    return this.view(this.rows.get(id))
  }

  async activeDetailOf(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberRecord | null> {
    return this.view(this.activeOf(workspaceId, userId))
  }

  async listActiveView(workspaceId: string): Promise<WorkspaceMemberRecord[]> {
    const accounts = this.catalog.accounts ?? []
    return this.liveIn(workspaceId).flatMap((row) => {
      const account = accounts.find((item) => item._id === row.user)
      if (!account || account.trashed) return []
      const view = this.view(row)
      if (!view) return []
      return [
        {
          ...view,
          user: { _id: account._id, name: account.name, email: account.email },
        },
      ]
    })
  }

  async activeUserIdsOf(workspaceId: string): Promise<string[]> {
    return this.liveIn(workspaceId).map((row) => row.user)
  }

  async activeUserIdsInGroups(
    workspaceId: string,
    groupIds: ReadonlyArray<string>,
  ): Promise<string[]> {
    return this.liveIn(workspaceId)
      .filter((row) => row.groups.some((group) => groupIds.includes(group)))
      .map((row) => row.user)
  }

  async activeWorkspaceIdsOf(userId: string): Promise<string[]> {
    return this.all()
      .filter((row) => row.user === userId && !row.trashed)
      .map((row) => row.workspace)
  }

  async isActiveMember(userId: string, workspaceId: string): Promise<boolean> {
    return this.activeOf(workspaceId, userId) !== undefined
  }

  async isActiveMemberElsewhere(
    userId: string,
    workspaceId: string,
  ): Promise<boolean> {
    return this.all().some(
      (row) =>
        row.user === userId && row.workspace !== workspaceId && !row.trashed,
    )
  }

  async groupHasActiveMembers(groupId: string): Promise<boolean> {
    return this.all().some(
      (row) => row.groups.includes(groupId) && !row.trashed,
    )
  }

  async archiveAllOf(workspaceId: string, at: Date): Promise<void> {
    for (const row of this.liveIn(workspaceId))
      this.rows.set(row.id, { ...row, trashed: true, trashedAt: at })
  }

  async restoreArchivedOf(workspaceId: string, since: Date): Promise<void> {
    for (const row of this.all()) {
      if (row.workspace !== workspaceId || !row.trashed) continue
      if (!row.trashedAt || row.trashedAt < since) continue
      this.rows.set(row.id, { ...row, trashed: false, trashedAt: null })
    }
  }

  async deleteAllOf(workspaceId: string): Promise<void> {
    for (const row of this.all())
      if (row.workspace === workspaceId) this.rows.delete(row.id)
  }

  async deleteOfUsers(userIds: ReadonlyArray<string>): Promise<void> {
    for (const row of this.all())
      if (userIds.includes(row.user)) this.rows.delete(row.id)
  }

  private all(): WorkspaceMemberProps[] {
    return [...this.rows.values()]
  }

  private liveIn(workspaceId: string): WorkspaceMemberProps[] {
    return this.all().filter(
      (row) => row.workspace === workspaceId && !row.trashed,
    )
  }

  private activeOf(
    workspaceId: string,
    userId: string,
  ): WorkspaceMemberProps | undefined {
    return this.all().find(
      (row) =>
        row.workspace === workspaceId && row.user === userId && !row.trashed,
    )
  }

  private restored(id: string): WorkspaceMember {
    const row = this.rows.get(id)
    if (!row) throw new Error('WorkspaceMember: insert sem leitura')
    return WorkspaceMember.restore(structuredClone(row))
  }

  private entity(
    row: WorkspaceMemberProps | undefined,
  ): WorkspaceMember | null {
    if (!row) return null
    return WorkspaceMember.restore(structuredClone(row))
  }

  /** The groups from the catalog, in the stored order; an unknown id drops. */
  private view(
    row: WorkspaceMemberProps | undefined,
  ): WorkspaceMemberRecord | null {
    if (!row) return null
    const state = structuredClone(row)
    const catalog = this.catalog.groups ?? []
    return {
      _id: state.id,
      workspace: state.workspace,
      user: state.user,
      groups: state.groups.flatMap((id) => {
        const group = catalog.find((item) => item._id === id)
        if (!group) return []
        return [structuredClone(group)]
      }),
      invitedBy: state.invitedBy,
      trashed: state.trashed,
      trashedAt: state.trashedAt,
      createdAt: state.createdAt ?? new Date(0),
      updatedAt: state.updatedAt,
    }
  }
}
