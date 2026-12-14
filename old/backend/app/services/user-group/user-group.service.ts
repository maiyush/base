import {
  AREA_CAPABILITY,
  ROLE,
  TABLE_PERMISSION,
  type Role,
} from '@lowcodejs/shared'
import type { Group, User, ValueOf } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { PermissionRepository } from '#repositories/permission/permission.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'

type GroupMetadata = {
  readonly name: string
  readonly description: string
}

/**
 * TOTAL map over `ROLE`. It was an array of objects with the `slug` inside: a
 * new role went into the enum without ever being provisioned, and without anything breaking.
 * The `name` is also what the `encompasses` refusal cites.
 */
export const SYSTEM_GROUP_METADATA = {
  [ROLE.MASTER]: {
    name: 'Master',
    description:
      'Acesso total ao sistema - gerencia tudo, incluindo configurações do sistema',
  },
  [ROLE.ADMINISTRATOR]: {
    name: 'Administrador',
    description:
      'Gerenciamento total de tabelas - gerencia todas as tabelas, campos e registros',
  },
  [ROLE.MANAGER]: {
    name: 'Gerente',
    description:
      'Cria suas próprias tabelas e gerencia tabelas onde é proprietário ou administrador. Pode visualizar e criar registros em todas as tabelas acessíveis',
  },
  [ROLE.REGISTERED]: {
    name: 'Registrado',
    description:
      'Pode visualizar tabelas e criar registros (respeitando visibilidade). Gerencia apenas tabelas onde é administrador',
  },
} as const satisfies Record<Role, GroupMetadata>

const MANAGER_PERMISSIONS: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>> = [
  TABLE_PERMISSION.CREATE_TABLE,
  TABLE_PERMISSION.UPDATE_TABLE,
  TABLE_PERMISSION.REMOVE_TABLE,
  TABLE_PERMISSION.VIEW_TABLE,
  TABLE_PERMISSION.CREATE_FIELD,
  TABLE_PERMISSION.UPDATE_FIELD,
  TABLE_PERMISSION.REMOVE_FIELD,
  TABLE_PERMISSION.VIEW_FIELD,
  TABLE_PERMISSION.CREATE_ROW,
  TABLE_PERMISSION.UPDATE_ROW,
  TABLE_PERMISSION.REMOVE_ROW,
  TABLE_PERMISSION.VIEW_ROW,
  TABLE_PERMISSION.EXPORT_ROW_CSV,
  TABLE_PERMISSION.IMPORT_ROW_CSV,
]

const REGISTERED_PERMISSIONS: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>> =
  [
    TABLE_PERMISSION.VIEW_TABLE,
    TABLE_PERMISSION.VIEW_FIELD,
    TABLE_PERMISSION.VIEW_ROW,
    TABLE_PERMISSION.CREATE_ROW,
    TABLE_PERMISSION.EXPORT_ROW_CSV,
    TABLE_PERMISSION.IMPORT_ROW_CSV,
  ]

// Master has all; Administrator manages Users and Menu, but not Groups,
// Settings, Tools nor Plugins; Manager/Registered none.
// MANAGE_WORKSPACE goes only to Master: administering the environment itself (inviting
// members, renaming, deleting) is the highest authority that exists inside it.
const ADMINISTRATOR_CAPABILITIES: ReadonlyArray<
  ValueOf<typeof AREA_CAPABILITY>
> = [AREA_CAPABILITY.MANAGE_USERS, AREA_CAPABILITY.MANAGE_MENU]

// Chat open to all groups by default (keeps the old behavior of
// "anyone logged in uses the chat"), now revocable per group through a permission.
const CHAT_CAPABILITIES: ReadonlyArray<ValueOf<typeof AREA_CAPABILITY>> = [
  AREA_CAPABILITY.MANAGE_CHAT,
]

// Fixed hierarchy of the system groups (Master encompasses Administrator, and so
// on). Since they are system groups, the hierarchy is defined by the code.
const ENCOMPASSES_BY_SLUG = {
  [ROLE.MASTER]: [ROLE.ADMINISTRATOR],
  [ROLE.ADMINISTRATOR]: [ROLE.MANAGER],
  [ROLE.MANAGER]: [ROLE.REGISTERED],
  [ROLE.REGISTERED]: [],
} as const satisfies Record<Role, ReadonlyArray<Role>>

/** The first reference list that names a missing or trashed record. */
export type UserGroupUnknownReference = 'permissions' | 'encompasses'

/**
 * What the group actions ask beyond the group itself: who belongs to it (the
 * accounts and the workspace memberships), whether its references exist, and
 * the four system groups the code owns in every plane. No contract
 * (`solid.md` §2): no I/O of its own, the reads and writes go through the
 * repositories and contracts it is built with. The rules of a group live in
 * `domain/user-group/`.
 *
 * The authority reads the groups through the repository, never through this
 * service, so injecting it here closes no DI cycle; `permission/` is not
 * injected here for the same reason.
 */
@Service()
export default class UserGroupService {
  constructor(
    private readonly users: UserRepository,
    private readonly workspaceLookup: WorkspaceLookupService,
    private readonly permissions: PermissionRepository,
    private readonly userGroups: UserGroupRepository,
    private readonly authority: UserGroupAuthorityService,
  ) {}

  /**
   * Does the MASTER group stay out of what the actor sees? It does for whoever
   * is not MASTER by the group closure: the listing, the export and the
   * detail hide it alike.
   */
  async hidesMasterFrom(actorId: string | undefined): Promise<boolean> {
    let actor: User | null = null
    if (actorId) actor = await this.users.findActiveView(actorId)
    return this.authority.shouldHideMaster(actor)
  }

  /**
   * Does the group have a linked user? It counts links through the main group **and**
   * through the additional ones, and through the environment membership: looking only at the account let
   * the group the environment members use go to the trash.
   */
  async hasMembers(groupId: string): Promise<boolean> {
    // `User` does not take the scope plugin (the account belongs to the installation), so the query
    // does not need a plan.
    if (await this.users.existsInGroup(groupId)) return true
    return this.workspaceLookup.groupHasMembers(groupId)
  }

  /**
   * The first list that cites a missing or trashed id. A trashed group in
   * `encompasses` escaped the grant check (the closure ignores the
   * trash) and, once restored, handed over what the actor did not have.
   */
  async unknownReference(input: {
    readonly permissions?: ReadonlyArray<string>
    readonly encompasses?: ReadonlyArray<string>
  }): Promise<UserGroupUnknownReference | null> {
    const permissions = [...new Set(input.permissions ?? [])]
    if (permissions.length > 0) {
      const found = await this.permissions.activeIdsAmong(permissions)
      if (found.size !== permissions.length) return 'permissions'
    }

    const encompasses = [...new Set(input.encompasses ?? [])]
    if (encompasses.length > 0) {
      const found = await this.userGroups.activeIdsAmong(encompasses)
      if (found.size !== encompasses.length) return 'encompasses'
    }

    return null
  }

  /**
   * `true` if any of these groups reaches MASTER or ADMINISTRATOR through the
   * `encompasses` closure, in the current plan: a custom group that encompasses a
   * privileged role grants the same authority, because it is that graph that
   * `isMaster`/`isPrivileged` read.
   */
  async grantsPrivilege(groupIds: ReadonlyArray<string>): Promise<boolean> {
    // Sequentially, not `Promise.all`: inside a transaction the session does not
    // accept parallel operations (_doc-lib/mongodb.md#crud/transactions).
    const privileged = await this.userGroups.findActiveBySlugs([
      ROLE.MASTER,
      ROLE.ADMINISTRATOR,
    ])
    const hierarchy = await this.userGroups.hierarchyOfActive()

    return privileged.some((group) => group.isReachedFrom(groupIds, hierarchy))
  }

  /**
   * Ensures the 4 system groups in a plan. Idempotent and **additive**:
   * metadata and hierarchy follow the code, but the permissions use
   * `$setOnInsert`/`$addToSet` so as not to drop manual customization; same
   * rule the global seeder applied before.
   *
   * `null` = the **installation** groups. It is the Setup Wizard plan: the
   * MASTER account is born in the installation, not inside an environment.
   */
  async ensureSystemGroups(workspaceId: string | null): Promise<Group[]> {
    const permissionIds = await this.permissions.activeIdsBySlug()

    const idsFor = (slugs: ReadonlyArray<string>): string[] =>
      slugs.flatMap((slug) => {
        const id = permissionIds.get(slug)
        if (!id) return []
        return [id]
      })

    const allPermissionIds = [...permissionIds.values()]

    // TOTAL map over `ROLE`: a role without declared permissions is no longer born
    // mute, it breaks compilation.
    const permissionsBySlug = {
      [ROLE.MASTER]: allPermissionIds,
      [ROLE.ADMINISTRATOR]: idsFor([
        ...MANAGER_PERMISSIONS,
        ...ADMINISTRATOR_CAPABILITIES,
        ...CHAT_CAPABILITIES,
      ]),
      [ROLE.MANAGER]: idsFor([...MANAGER_PERMISSIONS, ...CHAT_CAPABILITIES]),
      [ROLE.REGISTERED]: idsFor([
        ...REGISTERED_PERMISSIONS,
        ...CHAT_CAPABILITIES,
      ]),
    } as const satisfies Record<Role, string[]>

    // The scope does the filter and the stamp: the repository writes do not
    // mention `workspace` and still only see (and only create) groups
    // of this plan.
    //
    // The `dataDatabase`/`storagePrefix` come from the workspace itself, not from the
    // installation. `UserGroup` lives on the system connection and uses neither of the
    // two, but the store is global in the async context: building a workspace
    // store pointing to the installation database is a trap for the
    // next one who calls something that touches `dataDb()` from in here.
    const inPlane = async <T>(callback: () => Promise<T>): Promise<T> => {
      if (!workspaceId) return TenantScope.runInInstallationScope(callback)

      const workspace = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.workspaceLookup.findById(workspaceId),
      )

      if (!workspace) {
        throw new Error(
          `ensureSystemGroups: workspace ${workspaceId} não encontrado`,
        )
      }

      return TenantScope.runInPlane(workspace, callback)
    }

    const roles = Object.values(ROLE)

    return inPlane(async () => {
      for (const slug of roles) {
        const { name, description } = SYSTEM_GROUP_METADATA[slug]
        await this.userGroups.provisionSystemGroup(slug, {
          name,
          description,
          permissions: permissionsBySlug[slug],
        })
      }

      const idBySlug = new Map<string, string>()
      const grantedBySlug = new Map<string, ReadonlySet<string> | null>()
      for (const group of await this.userGroups.systemGroupGrants(roles)) {
        idBySlug.set(group.slug, group.id)
        grantedBySlug.set(group.slug, group.grantedByDefault)
      }

      // Second step, idempotent and additive: the hierarchy follows the code, and a
      // **new** default capability (e.g. MANAGE_WORKSPACE) reaches the
      // workspaces that already existed. Only the new one: the `$addToSet` of all of them on each
      // call gave back the capability the admin had revoked from the system
      // group -- and this runs in the seed of every boot and in `systemGroup()`.
      // `grantedByDefault` keeps what was already granted once; an old group,
      // without the field, has the current state as the starting point (the old code
      // had already given all) and gains nothing now.
      const capabilitiesBySlug = {
        [ROLE.MASTER]: allPermissionIds,
        [ROLE.ADMINISTRATOR]: idsFor([
          ...ADMINISTRATOR_CAPABILITIES,
          ...CHAT_CAPABILITIES,
        ]),
        [ROLE.MANAGER]: idsFor(CHAT_CAPABILITIES),
        [ROLE.REGISTERED]: idsFor(CHAT_CAPABILITIES),
      } as const satisfies Record<Role, string[]>

      for (const slug of roles) {
        const defaults = capabilitiesBySlug[slug]
        const granted = grantedBySlug.get(slug) ?? null
        let grant: string[] = []
        if (granted) grant = defaults.filter((id) => !granted.has(id))

        await this.userGroups.alignSystemGroup(slug, {
          encompasses: ENCOMPASSES_BY_SLUG[slug].flatMap((target) => {
            const id = idBySlug.get(target)
            if (!id) return []
            return [id]
          }),
          grant,
          defaults,
        })
      }

      return this.userGroups.listBySlugs(roles)
    })
  }

  /** System group of the plan by slug (`ROLE`). `null` = installation. */
  async systemGroup(workspaceId: string | null, slug: string): Promise<Group> {
    const groups = await this.ensureSystemGroups(workspaceId)
    const group = groups.find((candidate) => candidate.slug === slug)

    if (!group) {
      throw new Error(`Grupo de sistema ${slug} ausente no workspace`)
    }

    return group
  }

  // ── Account group invariant ──────────────────────────
  //
  // `user.group` and `user.groups[]` may **only** reference an installation
  // group (`workspace: null`). It is from there that the instance authority comes:
  // `UserGroupAuthorityService.isMaster`/`isPrivileged` resolve the closure inside
  // `runInInstallationScope`, so a scoped group id simply does not
  // show up in the map and the closure comes back empty -- no error, no log, denying every
  // guard that depends on it.
  //
  // The authority *inside* an environment does not come from there: it comes from
  // `WorkspaceMember.groups[]`, which references the groups of that environment.
  //
  // Whoever creates or edits an account from inside an environment receives from the client a
  // scoped id (the picker is fed by `GET /user-group`, which lists the current
  // plan). Writing that id straight to `user.group` was what broke the
  // legacy installation; that is why every write path translates here
  // before writing.

  /**
   * The **installation** group equivalent to `groupId`, by slug.
   *
   * An environment custom group has no counterpart in the installation and falls into
   * REGISTERED -- the same destination public sign-up already used when there was
   * no default environment yet. It never returns empty: `user.group` is read without
   * optional chaining on the client, and the account would have no group at all in the
   * listing.
   *
   * The read is `runUnfilteredAcrossWorkspaces` because the id comes from the client and
   * may be of any plan: under the current filter it would vanish and the translation
   * would become a silent REGISTERED for a group that exists.
   *
   * **It reads first, materializes only if missing.** Calling `systemGroup` directly was
   * shorter and was wrong: it goes through `ensureSystemGroups`, which does
   * `$set` on name/description and `$addToSet` on permissions of the four groups. That
   * runs on `POST /users` and on public sign-up (anonymous route), so renaming
   * "Registered" or revoking a capability by hand was undone on the next
   * sign-up -- and each call cost ~10 writes. The materialization stays
   * available for the legacy case in which the removed wave moved all the groups
   * of the installation into the environment and none was left here.
   */
  async installationGroupIdFor(
    groupId: string | null | undefined,
  ): Promise<string> {
    let slug: string = ROLE.REGISTERED

    if (groupId) {
      const group = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
        this.userGroups.findActiveById(groupId),
      )

      // An environment custom group has no counterpart in the installation: the
      // hierarchy map covers exactly the four system ones, so its absence
      // is the test. Outside the four, REGISTERED.
      const candidate = group?.slug
      if (candidate && candidate in ENCOMPASSES_BY_SLUG) slug = candidate
    }

    const existing = await TenantScope.runInInstallationScope(() =>
      this.userGroups.findActiveIdBySlug(slug),
    )

    if (existing) return existing

    const installation = await this.systemGroup(null, slug)

    return installation._id
  }
}
