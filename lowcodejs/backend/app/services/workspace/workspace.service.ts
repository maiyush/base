import { AREA_CAPABILITY, ROLE } from '@lowcodejs/shared'
import type { Workspace } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { Env } from '#start/env'

export type WorkspaceProvisionInput = {
  readonly name: string
  readonly slug: string
  readonly description?: string | null
  readonly owner: string
  /**
   * The installation's **default** workspace. Besides `isDefault`, it adopts
   * the installation's `DB_DATA_DATABASE` and the empty storage prefix (the
   * rule is `Workspace.create`'s).
   */
  readonly isDefault?: boolean
}

const DEFAULT_WORKSPACE_DESCRIPTION =
  'Ambiente padrão da instalação. É onde as tabelas, os menus e os registros existentes moram; os próximos ambientes nascem ao lado dele.'

/**
 * What spans the workspace, its groups and its memberships: the provisioning,
 * the account scope of the current plane and the administration invariant.
 *
 * Provisioning lives here, and not inline in a use-case, because it has four
 * callers that cannot diverge: the Setup Wizard (new installation), the
 * workspace creation API, the workspace import and the default workspace
 * seeder. No contract (`solid.md` §2): no I/O of its own, the documents come
 * from the `WorkspaceRepository` and the `WorkspaceMemberRepository`; the
 * rules of a workspace live in the `Workspace` entity.
 *
 * `workspace-clone/` stays out: it depends on the Table facade and on the
 * table packager, which this one does not need to know.
 */
@Service()
export default class WorkspaceService {
  /** The system group is a `user-group/` matter, and comes from there. */
  constructor(
    private readonly userGroup: UserGroupService,
    private readonly workspaces: WorkspaceRepository,
    private readonly members: WorkspaceMemberRepository,
    private readonly authority: UserGroupAuthorityService,
    private readonly workspaceLookup: WorkspaceLookupService,
    private readonly users: UserRepository,
  ) {}

  // ── Provisioning ──────────────────────────────────────────

  /** Creates the workspace, its system groups and the owner's membership. */
  async provision(input: WorkspaceProvisionInput): Promise<Workspace> {
    const workspace = await this.workspaces.open({
      name: input.name,
      slug: input.slug,
      description: input.description ?? null,
      owner: input.owner,
      isDefault: input.isDefault === true,
      installationDatabase: Env.DB_DATA_DATABASE,
    })

    const master = await this.userGroup.systemGroup(workspace.id, ROLE.MASTER)

    await this.members.enroll({
      workspace: workspace.id,
      user: input.owner,
      groups: [master._id],
    })

    const created = await this.workspaces.detail(workspace.id)
    if (!created) throw new Error('Workspace: insert sem leitura')
    return created
  }

  /**
   * The installation's **default** workspace, created **only** when there is
   * none yet.
   *
   * In an installation that already existed, migration 36 creates the default
   * by converting the installation itself. In a new one it is born here, at the
   * Setup Wizard step where the operator names the system: that is why the
   * wizard can warn, on screen, that the installation becomes the default
   * workspace with that name.
   *
   * The `slug` comes ready from the caller, derived from the name and made
   * unique against the existing workspaces. `null` when the installation
   * already has a default workspace.
   */
  async ensureDefault(input: {
    owner: string
    name: string
    slug: string
  }): Promise<Workspace | null> {
    // Without filtering `trashed`: the default is not archivable, but a
    // document marked by hand still holds the unique partial index, and a
    // second one would blow up in the database instead of returning `null`.
    const existing = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      this.workspaces.findDefault(),
    )

    if (existing) return null

    return this.provision({
      name: input.name,
      slug: input.slug,
      description: DEFAULT_WORKSPACE_DESCRIPTION,
      owner: input.owner,
      isDefault: true,
    })
  }

  // ── Account scope ─────────────────────────────────────────
  //
  // An account belongs to the **installation**, not to a workspace: it is born
  // once and invited to N workspaces. That is why the User model is not scoped
  // by the `ScopedCollection`; there is no `workspace` to stamp on it.
  //
  // The cut, then, is by **membership**: inside a workspace, the visible and
  // manageable accounts are its members. Without this `GET /users/paginated`
  // answered with the whole installation from inside any workspace: name and
  // e-mail of whoever only exists in another client.

  /**
   * Ids of the accounts that are members of the current workspace.
   *
   * `null` when the execution is **not inside a workspace**: installation or
   * maintenance. There the legitimate set is the whole installation, and the
   * caller applies no filter at all.
   *
   * No MASTER bypass here on purpose: inside workspace A the super admin is
   * administering A. The whole installation's view is one header away; without
   * `x-workspace` the request falls into the installation plane, which is where
   * that view lives.
   */
  async currentPlaneMemberIds(): Promise<string[] | null> {
    const workspaceId = TenantScope.currentWorkspaceId()
    if (!workspaceId) return null
    return this.members.activeUserIdsOf(workspaceId)
  }

  /**
   * Of the given ids, the members of the current workspace; outside a
   * workspace, all of them (the `null` of `currentPlaneMemberIds` cuts none).
   */
  async filterToCurrentPlane(ids: string[]): Promise<string[]> {
    const memberIds = await this.currentPlaneMemberIds()
    if (!memberIds) return ids

    const members = new Set(memberIds)
    return ids.filter((id) => members.has(id))
  }

  /**
   * The account is a legitimate target in the current plane: a member of the
   * workspace, or any account outside a workspace.
   */
  async isInCurrentPlane(id: string): Promise<boolean> {
    const memberIds = await this.currentPlaneMemberIds()
    if (!memberIds) return true
    return memberIds.includes(id)
  }

  // ── Workspace administration invariant ────────────────────
  //
  // From Baserow ("a workspace must have at least one admin"): if the only
  // administrator leaves or is demoted, nobody can invite, rename or delete
  // any more; the workspace is orphaned and only an installation super admin
  // solves it. "Administrator" is whoever has `MANAGE_WORKSPACE` in the group
  // closure of that workspace, not a dedicated role.

  /**
   * Capability closure of a set of groups, following `encompasses`, to ask
   * "what if their groups were these?" before writing. It is the authority's
   * `capabilitiesOfGroups`, run in the target workspace's plane (which may not
   * be the current one). A missing workspace has no group.
   */
  private async capabilitiesOf(
    plane: Workspace | null,
    groupIds: ReadonlyArray<string>,
  ): Promise<Set<string>> {
    if (!plane || groupIds.length === 0) return new Set()

    return TenantScope.runInPlane(plane, () =>
      this.authority.capabilitiesOfGroups([...groupIds]),
    )
  }

  /** Capabilities of `userId` in that workspace (empty when not a member). */
  private async memberCapabilities(
    plane: Workspace | null,
    workspaceId: string,
    userId: string | null,
  ): Promise<Set<string>> {
    if (!userId) return new Set()
    const member = await this.members.findActiveOf(workspaceId, userId)
    return await this.capabilitiesOf(plane, member?.groups ?? [])
  }

  /**
   * `true` when giving `groupIds` to `targetUserId` grants a capability the
   * actor does not hold in that workspace. Only what the target gains counts:
   * what the current groups already gave is not a grant. Without this, whoever
   * had only `MANAGE_WORKSPACE` put themselves (or an accomplice) in the group
   * with every capability of the workspace. The installation MASTER
   * administers any workspace and never exceeds: its ceiling is not the
   * workspace's.
   */
  async grantsBeyondActor(input: {
    workspaceId: string
    actorId: string
    targetUserId: string | null
    groupIds: string[]
  }): Promise<boolean> {
    const actor = await this.users.findActiveView(input.actorId)
    if (await this.authority.isMaster(actor)) return false

    const plane = await this.workspaceLookup.findById(input.workspaceId)
    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    const actorCaps = await this.memberCapabilities(
      plane,
      input.workspaceId,
      input.actorId,
    )
    const targetCaps = await this.memberCapabilities(
      plane,
      input.workspaceId,
      input.targetUserId,
    )
    const requested = await this.capabilitiesOf(plane, input.groupIds)

    return [...requested].some(
      (slug) => !targetCaps.has(slug) && !actorCaps.has(slug),
    )
  }

  /**
   * `true` when, removing `userId` (or swapping their groups for
   * `nextGroupIds`), the workspace would be left with no member holding
   * `MANAGE_WORKSPACE`.
   */
  async wouldOrphanWorkspace(input: {
    workspaceId: string
    userId: string
    nextGroupIds?: string[]
  }): Promise<boolean> {
    const plane = await this.workspaceLookup.findById(input.workspaceId)
    const members = await this.members.listActiveOf(input.workspaceId)

    for (const member of members) {
      // For the target, the state **after** the operation: the new groups, or
      // none when the operation is the removal.
      let groupIds = member.groups
      if (member.user === input.userId) groupIds = input.nextGroupIds ?? []

      const capabilities = await this.capabilitiesOf(plane, groupIds)

      if (capabilities.has(AREA_CAPABILITY.MANAGE_WORKSPACE)) return false
    }

    return true
  }
}
