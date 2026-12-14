import type { Group, Merge } from '@lowcodejs/shared'

import type {
  UserGroup,
  UserGroupHierarchy,
} from '#domain/user-group/user-group.entity'

/**
 * The stored path behind each `order-*` parameter, the same in the listing and
 * the export. Each use-case closes the map with
 * `satisfies Record<OrderParam<Payload>, string>`.
 */
export const USER_GROUP_SORT_PATH = {
  'order-name': 'name',
  'order-description': 'description',
  'order-created-at': 'createdAt',
} as const

export type UserGroupSortDirection = 'asc' | 'desc'

/** The filter of the group listing and its CSV export. */
export type UserGroupListCriteria = {
  readonly trashed: boolean
  /** Matches name or description, accent-insensitive. */
  readonly search?: string
  /** Leaves the MASTER group out: who is not MASTER does not see it. */
  readonly hideMaster: boolean
}

/** A page of the listing, sorted by stored paths. */
export type UserGroupPageCriteria = Merge<
  UserGroupListCriteria,
  {
    readonly sort: Readonly<Record<string, UserGroupSortDirection>>
    readonly skip: number
    readonly limit: number
  }
>

/** What a system group is born with in a plane. */
export type SystemGroupDefaults = {
  readonly name: string
  readonly description: string
  readonly permissions: ReadonlyArray<string>
}

/** A system group of the plane and the default grants it already received. */
export type SystemGroupGrant = {
  readonly id: string
  readonly slug: string
  /** `null` for a group older than the field: nothing to compare against. */
  readonly grantedByDefault: ReadonlySet<string> | null
}

/** The code-owned state of a system group, applied additively. */
export type SystemGroupAlignment = {
  readonly encompasses: ReadonlyArray<string>
  /** Permissions to add (never to remove: a revoked one stays revoked). */
  readonly grant: ReadonlyArray<string>
  /** Defaults to remember as granted once. */
  readonly defaults: ReadonlyArray<string>
}

/**
 * The user groups of the current plane (`domain.md` §5): the collection is
 * scoped, so every read and write sees only the current workspace (or the
 * installation) unless the method names a workspace. Writing paths take and
 * return the `UserGroup` entity; listing and detail return the response shape
 * (`Group`, with the permissions loaded) straight from the query. Every read
 * leaves the trash out unless the method says otherwise.
 */
export abstract class UserGroupRepository {
  /** A fresh id for `UserGroup.create`. */
  abstract nextId(): string

  abstract findActiveById(id: string): Promise<UserGroup | null>

  abstract findTrashedById(id: string): Promise<UserGroup | null>

  abstract findActiveByIds(ids: ReadonlyArray<string>): Promise<UserGroup[]>

  abstract findTrashedByIds(ids: ReadonlyArray<string>): Promise<UserGroup[]>

  abstract listTrashed(): Promise<UserGroup[]>

  /** The live groups that hold one of these exact slugs. */
  abstract findActiveBySlugs(slugs: ReadonlyArray<string>): Promise<UserGroup[]>

  /** The `encompasses` edges of every live group. */
  abstract hierarchyOfActive(): Promise<UserGroupHierarchy>

  /** Does any group hold the slug, trash included? */
  abstract slugInUse(slug: string): Promise<boolean>

  /** Does a live group hold the slug? */
  abstract activeSlugTaken(slug: string): Promise<boolean>

  /** The slugs of the live groups among `ids`, in stored order. */
  abstract slugsOfActive(ids: ReadonlyArray<string>): Promise<string[]>

  /** The live ids among `ids`. */
  abstract activeIdsAmong(ids: ReadonlyArray<string>): Promise<Set<string>>

  abstract findActiveIdBySlug(slug: string): Promise<string | null>

  /** The id of the group of the slug, trash included. */
  abstract findIdBySlug(slug: string): Promise<string | null>

  /** Is there a live group of this id? A malformed id answers `false`. */
  abstract existsActive(id: string): Promise<boolean>

  abstract create(group: UserGroup): Promise<void>

  /** Writes the group's state. The hidden `grantedByDefault` is not touched. */
  abstract save(group: UserGroup): Promise<void>

  /** Sends the live groups among `ids` to the trash; how many went. */
  abstract trash(ids: ReadonlyArray<string>, at: Date): Promise<number>

  /** Brings the trashed groups among `ids` back; how many came. */
  abstract restore(ids: ReadonlyArray<string>): Promise<number>

  /** Deletes for good; how many went. */
  abstract delete(ids: ReadonlyArray<string>): Promise<number>

  /**
   * Takes out of every `encompasses` the ids among `ids` that no longer
   * exist: a delete does not clear references, and the id stayed in the
   * closure of whoever encompassed it.
   */
  abstract dropDanglingEncompasses(ids: ReadonlyArray<string>): Promise<void>

  /** The group as the detail shows it, trash included. */
  abstract detail(id: string): Promise<Group | null>

  /** Every match of the listing, by name. */
  abstract listMatching(criteria: UserGroupListCriteria): Promise<Group[]>

  abstract pageMatching(criteria: UserGroupPageCriteria): Promise<Group[]>

  abstract countMatching(criteria: UserGroupListCriteria): Promise<number>

  /** Every live group, by name: what the closure of an account walks. */
  abstract listActiveView(): Promise<Group[]>

  /** The groups of these ids, trash included: the audit log names them. */
  abstract findManyByIds(ids: ReadonlyArray<string>): Promise<Group[]>

  /**
   * The live groups that match a reference: `_id`, name or slug (case
   * insensitive). What a USER_GROUP column of a CSV import holds.
   */
  abstract findActiveByReferences(
    references: ReadonlyArray<string>,
  ): Promise<Group[]>

  /**
   * The live groups of a **given** workspace, even when it is not the current
   * plane, by name. Escapes the automatic scope with the explicit `workspace`
   * in the query itself, the only safe way to do it.
   */
  abstract listActiveInWorkspace(
    workspaceId: string,
    ids?: ReadonlyArray<string>,
  ): Promise<Group[]>

  /** The id of the live group of the slug in a given workspace. */
  abstract findActiveIdInWorkspace(
    workspaceId: string,
    slug: string,
  ): Promise<string | null>

  /**
   * Upserts a system group by slug: name and description follow the code,
   * permissions only on insert, so a manual change survives.
   */
  abstract provisionSystemGroup(
    slug: string,
    defaults: SystemGroupDefaults,
  ): Promise<void>

  /** The groups of these slugs, trash included, with their default grants. */
  abstract systemGroupGrants(
    slugs: ReadonlyArray<string>,
  ): Promise<SystemGroupGrant[]>

  abstract alignSystemGroup(
    slug: string,
    alignment: SystemGroupAlignment,
  ): Promise<void>

  /** The groups of these slugs, trash included, as the response brings them. */
  abstract listBySlugs(slugs: ReadonlyArray<string>): Promise<Group[]>
}
