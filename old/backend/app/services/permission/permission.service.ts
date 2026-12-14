import {
  left,
  right,
  PERMISSION_TARGET,
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TABLE_TYPE,
  USER_STATUS,
  ACCESS_DENIAL,
  PROFILE_ACCESS,
  TABLE_ID_DENIAL,
  TABLE_PROFILE_MATRIX,
  TableOwnership,
  UserRoles,
} from '@lowcodejs/shared'
import type {
  Either,
  AccessDenial,
  PermissionBinding,
  Table,
  TableMember,
  User,
  TableIdDenial,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

export type BindingCheck = {
  /** User group closure. */
  readonly groupIds: Set<string>
  /** User capability closure. */
  readonly capabilities: Set<string>
  /**
   * Capability required in the `GROUP` intersection: being in the group is not enough, the
   * closure also needs to contain this capability. `null` skips the intersection; it is the
   * case of the menu, where the binding is only visibility, not permission.
   */
  readonly requiredCapability: string | null
  /**
   * Answer when there is no binding. Table action and menu deny (only allow what
   * was explicitly granted); the field decides per context, and an entirely absent
   * permissions map counts as PUBLIC.
   */
  readonly whenAbsent: boolean
}

export type AccessOwnership = {
  isOwner: boolean
  isAdministrator: boolean
  // When true, access was granted to a guest with a profile that can only
  // act on their own records (contributor profile). The row use-case
  // must compare `row.creator` with the user before concluding update/remove.
  ownOnly?: boolean
}

export type AccessCheckResult =
  | { readonly allowed: true; readonly ownership?: AccessOwnership }
  | { readonly allowed: false; readonly denial: AccessDenial }

export type AccessCheckInput = {
  readonly table?: Table
  readonly userId?: string
  readonly userRole?: string
  readonly user?: User | null
  readonly requiredPermission: ValueOf<typeof TABLE_PERMISSION>
  readonly httpMethod: string
}

@Service()
export default class PermissionService {
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly tables: TableRepository,
    private readonly users: UserRepository,
  ) {}

  /**
   * The account has the capability in the group closure (main group + additional
   * + encompassed), not only in the direct group. A Manager satisfies the permissions
   * of Registered. `null` allows.
   */
  private async capabilityDenial(
    user: User | null,
    permission: ValueOf<typeof TABLE_PERMISSION>,
  ): Promise<AccessDenial | null> {
    // No account is a permission refusal (403 `FORBIDDEN`), not a missing
    // record: the check runs **after** the authentication middleware.
    if (!user) return ACCESS_DENIAL.NO_USER

    const inactive = this.inactiveDenial(user)
    if (inactive) return inactive

    const capabilities = await this.userGroup.resolveCapabilities(user)
    if (!capabilities.has(permission)) {
      return ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS
    }

    return null
  }

  private inactiveDenial(user: User | null): AccessDenial | null {
    if (!user || user.status !== USER_STATUS.ACTIVE) {
      return ACCESS_DENIAL.USER_NOT_ACTIVE
    }
    return null
  }

  /**
   * The same decision as `authorize`, for a table that is **not** the route one.
   *
   * It exists because several paths cross the table boundary: the target comes
   * by `_id` in the body (relationship, import, clone, import plan) and
   * not by the route `:slug`, so `TableAccessMiddleware` -- which only knows
   * the route slug -- never covers it. Without this, each of those paths
   * needed to remember to load the target table and call `authorize` by hand, and
   * none remembered.
   *
   * Loads the table by `_id` under the current scope, so an id from another
   * workspace answers as missing. Returns the table when it allows -- the
   * caller almost always needs it right after, and returning it avoids the
   * second query -- and the reason when it denies; the caller translates it through
   * `tableIdDenialException` (`#features/_shared.access-refusal`).
   */
  async accessToTableId(input: {
    tableId: string
    requiredPermission: ValueOf<typeof TABLE_PERMISSION>
    user?: User | null
    userId?: string
    userRole?: string
    httpMethod: string
  }): Promise<Either<TableIdDenial, Table>> {
    // the model `scoped: true` does the per-environment cut: an id from another
    // workspace is not "denied", it is missing -- and the response does not distinguish the
    // two, so the id does not become an existence oracle across tenants.
    const table = await this.tables.activeDetail(input.tableId)

    if (!table) return left(TABLE_ID_DENIAL.TABLE_NOT_FOUND)

    // The omitted actor is loaded here. Whoever crosses the table boundary
    // (relationship, import, clone, import plan) only has the requester's id;
    // repeating this query in each of them was a guarantee that one day one would
    // forget and the guard would pass with `user: null`, which denies everything by
    // accident instead of by decision.
    let user = input.user
    if (user === undefined && input.userId) {
      user = await this.users.findActiveView(input.userId)
    }

    const decision = await this.authorize({
      table,
      userId: input.userId,
      // `UserRoles.resolve`, not a raw `group?.slug`: the slug is lowercase in the database and
      // `ROLE` is uppercase, and an account without a primary group (a member that only has
      // `WorkspaceMember.groups`) needs to fall into REGISTERED instead of becoming
      // `undefined` -- which here would give 401 on every new guard.
      userRole: input.userRole ?? UserRoles.resolve(user),
      user: user ?? null,
      requiredPermission: input.requiredPermission,
      httpMethod: input.httpMethod,
    })
    if (!decision.allowed) return left(decision.denial)

    return right(table)
  }

  /**
   * Ids of the environment tables the actor sees (VIEW_TABLE), by the same
   * decision as `authorize`. It is the cut of every table listing: the
   * paginated one and the CSV export. A copy of it in each use-case already left the CSV
   * without any cut.
   */
  async visibleTableIds(input: {
    actorUserId?: string
    userRole?: string
    trashed: boolean
  }): Promise<Array<string>> {
    const candidates = await this.tables.listOfType(
      TABLE_TYPE.TABLE,
      input.trashed,
    )

    let actor: User | null = null
    if (input.actorUserId) {
      actor = await this.users.findActiveView(input.actorUserId)
    }

    // An active privileged actor sees all: it is the first branch of `checkTableAccess`,
    // which the loop below repeated table by table -- the actor group closure
    // resolved once per table. An inactive one goes through the loop, which still
    // allows the public ones.
    const userRole = input.userRole ?? UserRoles.resolve(actor)
    if (
      input.actorUserId &&
      userRole &&
      actor?.status === USER_STATUS.ACTIVE &&
      (await this.userGroup.isPrivileged(actor))
    ) {
      return candidates.map((table) => String(table._id))
    }

    const visible: Array<string> = []
    for (const table of candidates) {
      // A denial hides the table from the listing, like the menu.
      const decision = await this.authorize({
        table,
        userId: input.actorUserId,
        userRole,
        user: actor,
        requiredPermission: TABLE_PERMISSION.VIEW_TABLE,
        httpMethod: 'GET',
      })
      if (decision.allowed) visible.push(String(table._id))
    }

    return visible
  }

  /**
   * The whole table access decision: resolves the public branch and, outside
   * it, requires the authenticated user. Returns the decision; whoever denies is whoever
   * asks, from `denial`.
   *
   * It is the only method callers should use. Before, the decision was
   * split into `isPublicAccess` + `checkTableAccess`, **in this order**, and each
   * caller needed to compose both: `menu/menus/list` composed only the second,
   * and hid from the anonymous visitor every item pointing to a public table.
   */
  async authorize(input: AccessCheckInput): Promise<AccessCheckResult> {
    // The public branch resolves inside: it was the caller that needed to remember
    // to ask `isPublicAccess` first, and `menu/menus/list` did not ask —
    // `checkTableAccess` throws 401 without `userId`, so a menu item pointing
    // to a table with a PUBLIC binding vanished for the anonymous visitor.
    // Public allows everyone, but the owner and ADMIN member remain who they
    // are: without `ownership` the field visibility treated them as
    // strangers and hid what they administer.
    if (this.isPublicAccess(input)) {
      const ownership = this.publicOwnership(input)
      if (ownership) return { allowed: true, ownership }
      return { allowed: true }
    }

    return this.checkTableAccess(input)
  }

  /**
   * `true` when the actor `permission` on the table only applies to their rows
   * (contributor profile). For the route that comes in through one permission but, in
   * this case, does another -- the auto-save with `?_id=` and the new group item are
   * row edits, so UPDATE_ROW. Loads the account by id and decides through
   * `authorize`; the denial comes back as `left`, and the caller translates it.
   */
  async ownOnlyFor(
    table: Table,
    actorUserId: string | undefined,
    permission: ValueOf<typeof TABLE_PERMISSION>,
  ): Promise<Either<AccessDenial, boolean>> {
    const actor = await this.users.findActiveView(actorUserId ?? '')
    const access = await this.authorize({
      table,
      userId: actorUserId,
      userRole: UserRoles.resolve(actor),
      user: actor,
      requiredPermission: permission,
      httpMethod: 'PATCH',
    })
    if (!access.allowed) return left(access.denial)
    return right(access.ownership?.ownOnly === true)
  }

  private publicOwnership(input: AccessCheckInput): AccessOwnership | null {
    const { table, userId } = input
    if (!table || !userId) return null

    const { member, isOwner } = this.ownershipOf(table, userId)
    const isAdministrator = member?.profile === TABLE_PROFILE.ADMIN
    if (!isOwner && !isAdministrator) return null

    return { isOwner, isAdministrator: !isOwner && isAdministrator }
  }

  /**
   * The user member on the table and whether they are the owner: through the `owner` field (legacy)
   * or an OWNER membership. `owner` arrives hydrated (`User`), and `toString()`
   * of an object is "[object Object]": `TableOwnership.isOwnedBy` goes down to `_id`.
   */
  private ownershipOf(
    table: Table,
    userId: string,
  ): { member: TableMember | undefined; isOwner: boolean } {
    return {
      member: table.members?.find((m) => m.user?.toString() === userId),
      isOwner: TableOwnership.isOwnedBy(table, userId),
    }
  }

  private isPublicAccess(input: AccessCheckInput): boolean {
    const { table, requiredPermission } = input
    if (!table?.permissions) return false

    // The action is public when its binding points to PUBLIC.
    const binding = table.permissions[requiredPermission]
    return binding?.kind === PERMISSION_TARGET.PUBLIC
  }

  /**
   * Checks full access permissions for an **authenticated** user and
   * returns the decision. It does not resolve the public branch — whoever serves a request uses
   * `authorize`.
   */
  async checkTableAccess(input: AccessCheckInput): Promise<AccessCheckResult> {
    const { table, userId, userRole, user, requiredPermission } = input

    if (!userId || !userRole) {
      // No log. Denying a visitor here is the **expected** path, not an
      // incident: `menu/menus/list` calls this check per linked table
      // inside a `try/catch` whose only purpose is to hide the menu
      // item. A `console.warn` here made every anonymous pageview write
      // `[permission][401] ... hasUser: false` to stderr, one line per table
      // — and it was that noise that sent a 403 investigation after the
      // wrong hypothesis. Whoever wants to observe the denial has the HTTP status.
      // `AUTHENTICATION_REQUIRED`, not `USER_NOT_AUTHENTICATED`: this is the
      // same case the authentication guard reports — an absent or expired
      // session —, and it is by the `code` that the client transport decides
      // to renew the token. `USER_NOT_AUTHENTICATED` is neither in the catalog nor in the
      // frontend `HTTPErrorCode`, so an expired token on a table route
      // became an on-screen error instead of a silent refresh.
      return { allowed: false, denial: ACCESS_DENIAL.UNAUTHENTICATED }
    }

    // A privileged actor (MASTER/ADMINISTRATOR in the group closure, not only in the main
    // group) has full access if active.
    if (await this.userGroup.isPrivileged(user ?? null)) {
      const inactive = this.inactiveDenial(user ?? null)
      if (inactive) return { allowed: false, denial: inactive }
      return { allowed: true }
    }

    // CREATE_TABLE: only check the group permission
    if (requiredPermission === TABLE_PERMISSION.CREATE_TABLE) {
      const denial = await this.capabilityDenial(
        user ?? null,
        requiredPermission,
      )
      if (denial) return { allowed: false, denial }
      return { allowed: true }
    }

    if (!table) {
      return { allowed: false, denial: ACCESS_DENIAL.TABLE_REQUIRED }
    }

    // Table owner: full access.
    const { member, isOwner } = this.ownershipOf(table, userId)

    if (isOwner) {
      const inactive = this.inactiveDenial(user ?? null)
      if (inactive) return { allowed: false, denial: inactive }
      return {
        allowed: true,
        ownership: { isOwner: true, isAdministrator: false },
      }
    }

    // Requires an active user for any action beyond the public ones.
    const inactive = this.inactiveDenial(user ?? null)
    if (inactive) return { allowed: false, denial: inactive }

    const ownership = {
      isOwner: false,
      isAdministrator: member?.profile === TABLE_PROFILE.ADMIN,
    }

    // 1. Does the guest profile grant the action? A collaborator (EDITOR,
    // CONTRIBUTOR, VIEWER) follows the same intersection as the group binding:
    // the profile only grants what the account's global capability also
    // grants (decision #65). ADMIN stays the table authority, like the owner.
    if (
      member &&
      (await this.profileAllows(member, requiredPermission, user ?? null))
    ) {
      const access = TABLE_PROFILE_MATRIX[member.profile][requiredPermission]
      if (access === PROFILE_ACCESS.ALLOW) {
        return { allowed: true, ownership }
      }
      if (access === PROFILE_ACCESS.OWN) {
        return { allowed: true, ownership: { ...ownership, ownOnly: true } }
      }
      // DENY: ainda pode ser liberado pelo binding por grupo abaixo.
    }

    // 2. Does the action binding (Group|Public|Nobody) allow?
    if (
      await this.actionBindingAllows(table, requiredPermission, user ?? null)
    ) {
      return { allowed: true, ownership }
    }

    // A table the actor reaches by no action answers like a missing slug
    // (`backend.md` §4.6, uniform 404): the 403 told a stranger it exists.
    // A member always sees it (every profile has VIEW_TABLE), and so does who
    // some other binding lets in, such as the public form of a survey.
    if (member || (await this.anyActionBindingAllows(table, user ?? null))) {
      return {
        allowed: false,
        denial: ACCESS_DENIAL.INSUFFICIENT_PERMISSIONS,
      }
    }

    return { allowed: false, denial: ACCESS_DENIAL.TABLE_HIDDEN }
  }

  /** The member profile counts for the action: ADMIN always, a collaborator with the capability. */
  private async profileAllows(
    member: TableMember,
    permission: ValueOf<typeof TABLE_PERMISSION>,
    user: User | null,
  ): Promise<boolean> {
    if (member.profile === TABLE_PROFILE.ADMIN) return true
    const capabilities = await this.userGroup.resolveCapabilities(user)
    return capabilities.has(permission)
  }

  /**
   * Whether any action binding of the table lets the actor in. Only the
   * denial path asks, and the group closure is resolved once, and only when a
   * GROUP binding exists.
   */
  private async anyActionBindingAllows(
    table: Table,
    user: User | null,
  ): Promise<boolean> {
    const bindings = Object.values(TABLE_PERMISSION).map((action) => ({
      action,
      binding: table.permissions?.[action],
    }))

    if (
      bindings.some(({ binding }) => binding?.kind === PERMISSION_TARGET.PUBLIC)
    )
      return true

    if (
      !bindings.some(({ binding }) => binding?.kind === PERMISSION_TARGET.GROUP)
    )
      return false

    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    const groupIds = await this.userGroup.resolveUserGroupIds(user)
    const capabilities = await this.userGroup.resolveCapabilities(user)

    return bindings.some(({ action, binding }) =>
      this.bindingAllows(binding, {
        groupIds,
        capabilities,
        requiredCapability: action,
        whenAbsent: false,
      }),
    )
  }

  /**
   * Evaluates the binding of an action: PUBLIC allows all; GROUP allows by
   * intersection (the user needs the binding group in the closure AND the action global
   * capability in the group closure); NOBODY denies.
   *
   * Intersection (group AND table): opening the table to a group only grants the
   * action to whoever also has the corresponding global permission. E.g.: a table with
   * VIEW_ROW opened to group X does not let a member of X see records if X
   * does not have the "Visualizar registro" permission. PUBLIC and visitors do not
   * depend on group/capability.
   */
  bindingAllows(
    binding: PermissionBinding | null | undefined,
    check: BindingCheck,
  ): boolean {
    if (!binding) return check.whenAbsent

    if (binding.kind === PERMISSION_TARGET.PUBLIC) return true
    if (binding.kind !== PERMISSION_TARGET.GROUP) return false

    if (!binding.group) return false
    if (
      check.requiredCapability !== null &&
      !check.capabilities.has(check.requiredCapability)
    ) {
      return false
    }

    return check.groupIds.has(binding.group)
  }

  /** Binding of a table action, resolving the user closure on the spot. */
  private async actionBindingAllows(
    table: Table,
    action: ValueOf<typeof TABLE_PERMISSION>,
    user: User | null,
  ): Promise<boolean> {
    const binding = table.permissions?.[action]

    // Resolving the closure costs two queries; only the GROUP branch needs it.
    if (binding?.kind !== PERMISSION_TARGET.GROUP) {
      return this.bindingAllows(binding, {
        groupIds: new Set(),
        capabilities: new Set(),
        requiredCapability: action,
        whenAbsent: false,
      })
    }

    return this.bindingAllows(binding, {
      groupIds: await this.userGroup.resolveUserGroupIds(user),
      capabilities: await this.userGroup.resolveCapabilities(user),
      requiredCapability: action,
      whenAbsent: false,
    })
  }
}
