import type { User, WorkspaceMember, Group } from '@lowcodejs/shared'
import { AREA_CAPABILITY, ROLE } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

/** The decision of entering an environment. See `enterWorkspace`. */
export type WorkspaceEntry =
  | { readonly admitted: false }
  | { readonly admitted: true; readonly membership: WorkspaceMember | null }

/**
 * Account **authority**: what it can do, resolved through the group closure.
 *
 * It left `UserGroupService` due to ISP. The facade had 18 methods and 40
 * consumers; **24 of them called only these eight**, and injected the eighteen
 * to ask `isMaster`. The other 14 only use the group structure (create,
 * find, check cycle), which stays in the facade.
 *
 * The cut is not arbitrary: no structure method calls one from here, and these
 * only depend on the groups collection, on `UserRepository` and on
 * `WorkspaceLookupContract` — a closed subgraph, without a cycle.
 */
@Service()
export default class UserGroupAuthorityService {
  constructor(
    private readonly users: UserRepository,
    private readonly workspaceLookup: WorkspaceLookupService,
    private readonly userGroups: UserGroupRepository,
  ) {}

  /**
   * Set of group ids the user satisfies: the transitive closure of
   * `{group} ∪ groups` following `encompasses`. Used to decide whether an action
   * binding (GROUP) is met.
   */
  async resolveUserGroupIds(user: User | null): Promise<Set<string>> {
    const closure = await this.workspaceClosure(user)
    return new Set(closure.map((group) => group._id))
  }

  /**
   * Ids of the groups the user belongs to **directly**, in the current plan:
   * inside an environment, those of `WorkspaceMember`; in the installation, `group`
   * (legacy, singular) plus the account `groups[]`.
   *
   * The plan matters because the consumer fills a row `USER_GROUP` field
   * (`fillWithCurrentUserGroupsWhenEmpty`), and the value of that field is an id of the
   * row plan. Returning the account group there wrote an installation id into a
   * scoped field: the populate does not find it, the row-access guard does not match and the row
   * vanishes for its own creator.
   *
   * Without the `encompasses[]` closure, unlike `resolveUserGroupIds`: here
   * the question is "which groups this person belongs to", not "what access they
   * satisfy".
   *
   * Returns an empty list if the account does not exist, is in the trash, or is not
   * a member of the current environment.
   */
  async directGroupIdsOf(userId: string): Promise<string[]> {
    if (!userId) return []

    // Inside an environment the direct groups are those of the **membership**. Whoever
    // consumes this fills a row `USER_GROUP` field, and the value of that
    // field is an id of the row plan -- always an environment. Returning
    // `user.group` there wrote an installation id into a scoped field: the populate
    // (`services/field/populate-map.ts`) does not find it and the field comes back empty, the
    // row-access guard does not match and the row vanishes for its own creator, and the
    // group notification reaches nobody.
    const workspaceId = TenantScope.currentWorkspaceId()

    if (workspaceId) {
      const membership = await this.workspaceLookup.findMembership(
        workspaceId,
        userId,
      )

      if (!membership) return []

      return Array.from(new Set(this.memberGroupIds(membership)))
    }

    const user = await this.users.findActiveView(userId)
    if (!user) return []

    // `group`/`groups` arrive populated by the schema hooks, so the ids come
    // from `_id` and not from the value itself; it is what the private `directGroupIds` already
    // resolves for the instance closure.
    return Array.from(new Set(this.directGroupIds(user)))
  }

  /**
   * Slugs of the groups of the user closure in the current plan (`MASTER`,
   * `ADMINISTRATOR`, or the slug of a custom group).
   *
   * Sibling of `resolveCapabilities`: same closure, projected onto the group slug instead
   * of its permissions. It exists for the extension manifest, whose
   * `permissions.view` is a list of group slugs and not of capabilities.
   *
   * Since it follows `encompasses`, the hierarchy comes for free: the closure of an
   * ADMINISTRATOR contains `MANAGER`, so it sees what was released to
   * Manager without the manifest needing to repeat the slugs above.
   */
  async resolveGroupSlugs(user: User | null): Promise<Set<string>> {
    const closure = await this.workspaceClosure(user)
    return new Set(closure.map((group) => group.slug))
  }

  /**
   * Union of the permissions (slugs) of the closure of a set of groups, in the current
   * plan. It is what a group **inherits** when encompassing them: the guard of
   * "do not grant what you do not have" needs to count that, not only the direct
   * permissions.
   */
  async capabilitiesOfGroups(groupIds: string[]): Promise<Set<string>> {
    return this.capabilitiesFrom(await this.closureFrom(groupIds))
  }

  /**
   * `true` if giving `groupIds` to `target` (`null` for an account being
   * created) grants, in the current plane, a capability the actor does not
   * hold. Only what the target gains counts: what it already has through its
   * current groups is not a grant (the user form echoes them), and neither is
   * what the plane's REGISTERED group gives to every account. MASTER never
   * exceeds. Same ceiling as the workspace invite and the user-group routes:
   * without it a `MANAGE_USERS` holder put itself, or an account it controls,
   * in a custom group with `MANAGE_SETTINGS`.
   */
  async grantsBeyondActor(input: {
    actor: User | null
    target: User | null
    groupIds: string[]
  }): Promise<boolean> {
    if (input.groupIds.length === 0) return false
    if (await this.isMaster(input.actor)) return false

    const registered = await this.userGroups.findActiveIdBySlug(ROLE.REGISTERED)
    const baselineIds: string[] = []
    if (registered) baselineIds.push(registered)

    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    const actorCaps = await this.resolveCapabilities(input.actor)
    const targetCaps = await this.resolveCapabilities(input.target)
    const baseline = await this.capabilitiesOfGroups(baselineIds)
    const requested = await this.capabilitiesOfGroups(input.groupIds)

    return [...requested].some(
      (slug) =>
        !actorCaps.has(slug) && !targetCaps.has(slug) && !baseline.has(slug),
    )
  }

  /**
   * Union of the permissions (slugs) of all groups of the user closure. Used
   * by the area capabilities (MANAGE_USERS, MANAGE_MENU, etc.) and by the
   * table permissions inherited from the group.
   */
  async resolveCapabilities(user: User | null): Promise<Set<string>> {
    return this.capabilitiesFrom(await this.workspaceClosure(user))
  }

  /**
   * Same union as `resolveCapabilities`, but always through the **installation**
   * closure, whatever the request plan.
   *
   * Inside an environment `resolveCapabilities` answers by membership: it is the
   * right question for environment data, and the wrong one for what belongs to the account
   * (password, e-mail, status), which holds in all of its environments.
   */
  async resolveInstallationCapabilities(
    user: User | null,
  ): Promise<Set<string>> {
    return this.capabilitiesFrom(await this.instanceClosure(user))
  }

  /**
   * `true` if the user is privileged: some group of the closure (`{group} ∪ groups`
   * following `encompasses`) has slug MASTER or ADMINISTRATOR. Single source of
   * truth for the "full access" shortcuts; replaces the scattered
   * `role === ROLE.MASTER/ADMINISTRATOR` comparisons, which saw only the
   * main group (singular) and ignored additional/encompassed groups.
   */
  async isPrivileged(user: User | null): Promise<boolean> {
    const closure = await this.instanceClosure(user)
    return closure.some(
      (group) =>
        group.slug === ROLE.MASTER || group.slug === ROLE.ADMINISTRATOR,
    )
  }

  /**
   * `true` if the account has, in the **installation**, authority above REGISTERED:
   * a MASTER, ADMINISTRATOR or MANAGER group in the closure, or some area
   * capability (`AREA_CAPABILITY`).
   */
  async hasInstallationAuthority(user: User | null): Promise<boolean> {
    const above = new Set<string>([
      ROLE.MASTER,
      ROLE.ADMINISTRATOR,
      ROLE.MANAGER,
    ])
    const area = new Set<string>(Object.values(AREA_CAPABILITY))
    const closure = await this.instanceClosure(user)
    return closure.some(
      (group) =>
        above.has(group.slug) ||
        (group.permissions ?? []).some((permission) =>
          area.has(permission.slug),
        ),
    )
  }

  /**
   * `true` if the user is MASTER through the group closure (`{group} ∪ groups`
   * following `encompasses`). Different from `isPrivileged` (MASTER or
   * ADMINISTRATOR): used in decisions restricted to MASTER (area capability
   * bypass, protection of another MASTER trash, hiding the MASTER group from
   * administrators). Replaces the `role === ROLE.MASTER` comparisons, which
   * saw only the main group.
   */
  async isMaster(user: User | null): Promise<boolean> {
    const closure = await this.instanceClosure(user)
    return closure.some((group) => group.slug === ROLE.MASTER)
  }

  /**
   * `true` if the **installation** already has a MASTER account.
   *
   * A Setup Wizard question: it only creates the super admin while there is none,
   * and `GET /setup/status` reports the same fact on every page load. Both
   * answered with `users.some((u) => u.group?.slug === MASTER)` over the
   * whole accounts collection: a full scan on a public and hot route,
   * and still blind to `groups[]` — whoever got MASTER as an additional group did not
   * count.
   *
   * Resolves in the **installation** plan, for the same reason as `isMaster`: since
   * environments exist there is one MASTER copy per workspace, and only the
   * installation group grants installation authority.
   *
   * It does not follow `encompasses`, unlike `isMaster`: a custom group only exists
   * after the installation is up, and until then the only path to MASTER is
   * the system group.
   */
  async hasInstallationMaster(): Promise<boolean> {
    const master = await TenantScope.runInInstallationScope(() =>
      this.userGroups.findActiveIdBySlug(ROLE.MASTER),
    )

    if (!master) return false

    // `User` does not take the scope plugin (the account belongs to the installation), so this
    // query does not need a plan. `groups` goes along: MASTER as an additional
    // group is equal authority.
    return this.users.existsInGroup(master)
  }

  /**
   * `true` when the actor is **not** MASTER through the closure, in which case the
   * MASTER group vanishes from listings and detail. It only applied to ADMINISTRATOR, and
   * `GET /user-group` (no capability) delivered MASTER with its permissions to
   * any account.
   */
  async shouldHideMaster(user: User | null): Promise<boolean> {
    return !(await this.isMaster(user))
  }

  /**
   * Whether the account enters the environment, and with which membership. An active member enters with
   * their membership; the installation MASTER enters with none (`null`, so as
   * not to invent a tie that does not exist); the rest is refused. The error belongs to
   * the caller: the agent middleware cannot become an oracle, the cookie one and the
   * workspace hook answer 403.
   */
  async enterWorkspace(
    workspaceId: string,
    user: User,
  ): Promise<WorkspaceEntry> {
    const member = await this.workspaceLookup.findMembership(
      workspaceId,
      user._id,
    )
    if (member) return { admitted: true, membership: member }

    if (await this.isMaster(user)) return { admitted: true, membership: null }
    return { admitted: false }
  }

  /** Union of the permissions (slugs) of the groups of a closure. */
  private capabilitiesFrom(closure: Group[]): Set<string> {
    const capabilities = new Set<string>()
    for (const group of closure) {
      for (const permission of group.permissions ?? []) {
        capabilities.add(permission.slug)
      }
    }
    return capabilities
  }

  /** Ids of the groups of a membership (populated or not). */
  private memberGroupIds(membership: WorkspaceMember): string[] {
    return (membership.groups ?? []).flatMap((group) => {
      if (!group?._id) return []
      return [group._id]
    })
  }

  /**
   * Closure **of the current workspace**: the groups come from the membership, not from the account.
   * It is what makes the same user a Manager in one customer and Registered in another.
   *
   * Without a workspace in the context (instance route) it falls back to the instance closure;
   * otherwise a user without an environment would have no capability at all.
   */
  private async workspaceClosure(user: User | null): Promise<Group[]> {
    if (!user) return []

    const workspaceId = TenantScope.currentWorkspaceId()
    if (!workspaceId) return this.instanceClosure(user)

    const membership = await this.workspaceLookup.findMembership(
      workspaceId,
      user._id,
    )

    if (!membership) return []

    return this.closureFrom(this.memberGroupIds(membership))
  }

  /**
   * Closure **of the installation**: MASTER and ADMINISTRATOR are account properties,
   * not environment ones; it is what lets the super admin enter a workspace where
   * they are not a member (ToolJet Super Admin / Budibase Org Admin).
   *
   * Runs in the **installation** plan, not without a filter. `user.group` is a raw
   * id: `users/create` writes the group resolved in the plan where the account was
   * created, so an account born inside workspace A carries a group of
   * A. Resolving without a filter, A's Master would be recognized as the Master of the
   * **installation**, a silent privilege escalation. Filtering by
   * `workspace: null`, only an installation group grants installation authority;
   * the authority inside an environment keeps coming from the membership.
   */
  private async instanceClosure(user: User | null): Promise<Group[]> {
    if (!user) return []

    const directIds = this.directGroupIds(user)
    if (directIds.length === 0) return []

    return TenantScope.runInInstallationScope(() => this.closureFrom(directIds))
  }

  /**
   * Computes the transitive closure from direct ids, following `encompasses`.
   * Loads all groups once (they are few) and does an in-memory BFS over
   * the id -> group map, avoiding loading refs recursively.
   */
  private async closureFrom(directIds: string[]): Promise<Group[]> {
    if (directIds.length === 0) return []

    const byId = new Map(
      (await this.userGroups.listActiveView()).map((group) => [
        group._id,
        group,
      ]),
    )

    const visited = new Set<string>()
    const queue = [...directIds]

    while (queue.length > 0) {
      const id = queue.shift()
      if (!id) continue
      if (visited.has(id)) continue

      visited.add(id)

      const group = byId.get(id)
      if (!group) continue

      for (const encompassedId of group.encompasses ?? []) {
        if (!visited.has(encompassedId)) queue.push(encompassedId)
      }
    }

    const closure: Group[] = []
    for (const id of visited) {
      const group = byId.get(id)
      if (group) closure.push(group)
    }

    return closure
  }

  /**
   * Ids of the user **instance** groups: the main group plus the
   * additional ones of the account. Not to be confused with the per-workspace groups, which live
   * in the membership.
   */
  private directGroupIds(user: User): string[] {
    const ids: string[] = []

    if (user.group?._id) ids.push(user.group._id)

    for (const group of user.groups ?? []) {
      if (group?._id) ids.push(group._id)
    }

    return ids
  }
}
